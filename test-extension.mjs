import assert from "node:assert/strict";
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";

const directory = mkdtempSync(join(tmpdir(), "jewel-extension-test-"));
const extension = join(directory, "extension");
cpSync(new URL("./extension", import.meta.url), extension, { recursive: true });
for (const file of ["sites.js", "clippers/jewel.js", "clippers/marianos.js", "clip-coupons.js"]) {
  assert.equal(readFileSync(join(extension, file), "utf8"), readFileSync(new URL(file, import.meta.url), "utf8"));
}
const manifest = JSON.parse(readFileSync(join(extension, "manifest.json"), "utf8"));
// Invoke the action handler via CDP instead of a toolbar gesture in this test.
manifest.host_permissions = ["https://www.jewelosco.com/*", "https://www.marianos.com/*"];
// Chromium's built-in extensions can also start a worker named background.js.
manifest.background.service_worker = "jewel-test-worker.js";
cpSync(join(extension, "background.js"), join(extension, manifest.background.service_worker));
writeFileSync(join(extension, "manifest.json"), JSON.stringify(manifest));

const marianosFixture = readFileSync(new URL("./marianos-fixture.html", import.meta.url), "utf8");
const fixture = `<!doctype html><html><body><main class="coupon-grid-container"></main><script>
window.accepted = []; window.acceptedTimes = []; window.ignored = 0;
window.recycle = false;
window.addCoupon = id => {
  const host = document.createElement('loyalty-card-action-buttons');
  host.style.display = 'block'; host.className = 'coupon-grid-offer';
  const button = document.createElement('button');
  button.id = 'couponAddBtn' + id; button.textContent = 'Clip Coupon';
  button.setAttribute('aria-label', '$10.00 off Clip Coupon');
  button.onclick = () => {
    if (event && event.isTrusted) {
      const couponId = Number(button.id.replace('couponAddBtn', ''));
      accepted.push(couponId); acceptedTimes.push(performance.now()); button.disabled = true;
      setTimeout(() => {
        if (window.recycle && couponId >= 20 && couponId < 24) {
          button.id = 'couponAddBtn' + (couponId + 1); button.disabled = false;
        } else { button.textContent = 'Clipped'; }
      }, 80);
    } else { ignored++; }
  };
  host.append(button); document.querySelector('main').append(host);
};
addCoupon(1); addCoupon(2);
const more = document.createElement('button'); more.textContent = 'Load more';
more.setAttribute('aria-label', 'Load More coupons and deals');
more.onclick = () => { if (event.isTrusted) { addCoupon(3); more.remove(); } };
document.querySelector('main').append(more);
document.querySelector('button').click();
</script></body></html>`;

let socket;
const chrome = spawn(process.env.CHROMIUM || "chromium", [
  "--headless", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--no-first-run",
  "--disable-background-networking", "--remote-debugging-port=0",
  `--user-data-dir=${directory}/profile`, `--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
  "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });
const timeout = setTimeout(() => { console.error("Extension test timed out"); chrome.kill(); }, 45000);
try {
  const endpoint = await new Promise((resolve, reject) => {
    let output = "";
    chrome.on("error", reject);
    chrome.on("exit", code => reject(Error(`Chromium exited ${code}: ${output}`)));
    chrome.stderr.on("data", chunk => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) resolve(match[1]);
    });
  });
  socket = new WebSocket(endpoint);
  await once(socket, "open");
  let nextId = 0;
  const pending = new Map();
  const events = [];
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const request = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) request?.reject(Error(message.error.message));
      else request?.resolve(message.result);
    } else {
      for (const listener of events) listener(message);
    }
  });
  socket.addEventListener("close", () => {
    for (const request of pending.values()) request.reject(Error("Browser disconnected"));
  });
  const poll = async fn => {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const value = await fn();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error("Condition did not become true");
  };
  const worker = await poll(async () => (await send("Target.getTargets")).targetInfos.find(target =>
    target.type === "service_worker" && target.url.endsWith("/" + manifest.background.service_worker)));
  const page = (await send("Target.getTargets")).targetInfos.find(target => target.type === "page");
  const pageSession = (await send("Target.attachToTarget", { targetId: page.targetId, flatten: true })).sessionId;
  const workerSession = (await send("Target.attachToTarget", { targetId: worker.targetId, flatten: true })).sessionId;
  const evaluate = async (expression, sessionId = pageSession) => {
    const response = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (response.exceptionDetails) throw Error(JSON.stringify(response.exceptionDetails));
    return response.result.value;
  };
  const interceptionErrors = [];
  events.push(message => {
    if (message.method === "Fetch.requestPaused") {
      send("Fetch.fulfillRequest", {
        requestId: message.params.requestId, responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "text/html" }],
        body: Buffer.from(message.params.request.url.startsWith("https://www.marianos.com/") ? marianosFixture : fixture).toString("base64"),
      }, pageSession).catch(error => interceptionErrors.push(error));
    }
  });
  await send("Fetch.enable", { patterns: manifest.host_permissions.map(urlPattern => ({ urlPattern })) }, pageSession);
  await send("Page.navigate", { url: "https://www.jewelosco.com/loyalty/coupons-deals.html" }, pageSession);
  await poll(() => evaluate("window.ignored === 1"));
  assert.deepEqual(await evaluate("accepted"), [], "scripted click must be rejected");
  const start = "chrome.tabs.query({active:true, currentWindow:true}).then(tabs => start(tabs[0]))";
  const detached = "chrome.tabs.query({active:true,currentWindow:true}).then(tabs => chrome.debugger.sendCommand({tabId:tabs[0].id},'Runtime.evaluate',{expression:'1'}).then(() => false, () => true))";
  await evaluate(start, workerSession);
  await poll(() => evaluate("document.getElementById('jewel-coupon-clipper')?.textContent.includes('Finished the available')"));
  assert.deepEqual(await evaluate("accepted"), [1, 2, 3], "trusted clicks should clip all batches");
  assert.match(await evaluate("document.getElementById('jewel-coupon-clipper').textContent"), /Unconfirmed: 0/);
  await poll(() => evaluate("running.size === 0", workerSession));
  await poll(() => evaluate(detached, workerSession));
  console.log("PASS: scripted clicks rejected; extension clips three coupons with trusted input, loads more, and detaches.");

  await evaluate("window.recycle = true; addCoupon(20)");
  await evaluate(start, workerSession);
  await poll(() => evaluate("document.getElementById('jewel-coupon-clipper')?.textContent.includes('Finished the available')"));
  assert.deepEqual(await evaluate("accepted"), [1, 2, 3, 20, 21, 22, 23, 24]);
  assert.match(await evaluate("document.getElementById('jewel-coupon-clipper').textContent"), /Clicked: 5\. Unconfirmed: 0/);
  await poll(() => evaluate("running.size === 0", workerSession));
  await poll(() => evaluate(detached, workerSession));
  console.log("PASS: Chrome follows five coupon IDs through the same recycled button without unconfirmed timeouts.");
  const intervals = await evaluate("acceptedTimes.slice(4).map((time, index) => time - acceptedTimes[index + 3])");
  console.log(`Recycled-coupon fixture: ${Math.round(intervals.reduce((sum, ms) => sum + ms, 0) / intervals.length)} ms/clip on average (80 ms simulated site response).`);

  await evaluate("for (let id = 4; id < 15; id++) addCoupon(id)");
  await evaluate(start, workerSession);
  await poll(() => evaluate("document.getElementById('jewel-coupon-clipper')?.querySelector('button')?.textContent === 'Stop'"));
  await evaluate("document.getElementById('jewel-coupon-clipper').querySelector('button').click()");
  await poll(() => evaluate("running.size === 0", workerSession));
  await poll(() => evaluate(detached, workerSession));
  assert.ok((await evaluate("accepted.length")) < 14, "stop should interrupt the batch");
  assert.match(await evaluate("document.getElementById('jewel-coupon-clipper').textContent"), /Stopped/);
  assert.equal(interceptionErrors.length, 0);
  console.log("PASS: Stop interrupts the extension and releases its debugger session.");

  await send("Page.navigate", { url: "https://www.marianos.com/savings/cl/coupons/" }, pageSession);
  await poll(() => evaluate("document.querySelector('[data-testid=CouponActionButton-10]') !== null"));
  await evaluate(start, workerSession);
  await poll(() => evaluate("document.getElementById('jewel-coupon-clipper')?.textContent.includes('Finished the available')"));
  assert.deepEqual(await evaluate("accepted"), [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22]);
  assert.deepEqual(await evaluate("unexpected"), []);
  assert.match(await evaluate("document.getElementById('jewel-coupon-clipper').textContent"), /Unconfirmed: 0/);
  await evaluate("document.querySelector('#jewel-coupon-clipper button:last-of-type').click()");
  const report = await evaluate("JSON.parse(document.querySelector('#jewel-coupon-clipper textarea').value)");
  assert.equal(report.lastDialog.id, "saving", "only the real dialog should interrupt clipping");
  assert.equal(report.lastDialog.cleared, true);
  assert.equal(report.lastTargetChange.couponKey, "CouponActionButton-21");
  assert.equal(report.lastTargetChange.connected, false);
  assert.match(report.progress, /Clicked: 12\. Unconfirmed: 0/);
  await poll(() => evaluate(detached, workerSession));
  assert.equal(interceptionErrors.length, 0);
  console.log("PASS: Chromium waits for a dialog, handles a re-render after ten clicks, and detaches.");
} finally {
  clearTimeout(timeout);
  socket?.close();
  if (chrome.exitCode === null) {
    chrome.kill();
    await once(chrome, "exit");
  }
  rmSync(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
