import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, cpSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";

const directory = mkdtempSync(join(tmpdir(), "jewel-firefox-test-"));
const extension = join(directory, "extension");
cpSync(new URL("./extension-firefox", import.meta.url), extension, { recursive: true });
const manifest = JSON.parse(readFileSync(join(extension, "manifest.json"), "utf8"));
manifest.host_permissions = ["http://127.0.0.1/*"];
manifest.content_scripts = [{ matches: ["http://127.0.0.1/*"], js: ["test-start.js"] }];
writeFileSync(join(extension, "manifest.json"), JSON.stringify(manifest));
writeFileSync(join(extension, "test-start.js"), 'browser.runtime.sendMessage({type:"test-start"});');
let background = readFileSync(join(extension, "background.js"), "utf8");
// Substitute just the origin so both production path checks run against the fixture.
background = background.replace(String.raw`^https:\/\/(www\.)?jewelosco\.com`, String.raw`^http:\/\/127\.0\.0\.1:\d+`);
background += '\nbrowser.runtime.onMessage.addListener((message, sender) => { if (message.type === "test-start") return start(sender.tab); });';
writeFileSync(join(extension, "background.js"), background);
const originalSource = readFileSync(join(extension, "clip-coupons.js"), "utf8");
assert.equal(originalSource, readFileSync(new URL("./clip-coupons.js", import.meta.url), "utf8"));
writeFileSync(join(extension, "clip-coupons.js"), originalSource.replace("location.hostname", '"www.jewelosco.com"'));
const profile = join(directory, "profile");
mkdirSync(profile);
writeFileSync(join(profile, "user.js"), 'user_pref("browser.shell.checkDefaultBrowser",false);\nuser_pref("browser.startup.homepage_override.mstone","ignore");');

const fixture = `<!doctype html><html><body><main class="coupon-grid-container"></main><script>
window.accepted = []; window.ignored = 0; window.argumentTrust = []; window.unrelatedTrust = [];
window.originalEvent = Object.getOwnPropertyDescriptor(window, 'event');
const unrelated = document.createElement('button'); unrelated.textContent = 'Unrelated';
unrelated.onclick = () => unrelatedTrust.push(window.event.isTrusted);
document.body.append(unrelated);
window.addCoupon = id => {
  const host = document.createElement('loyalty-card-action-buttons');
  host.style.display = 'block'; host.className = 'coupon-grid-offer';
  const button = document.createElement('button'); button.id = 'couponAddBtn' + id;
  button.textContent = 'Clip Coupon';
  button.onclick = e => {
    if (event && event.isTrusted) {
      if (event.target !== button || event.type !== 'click') throw Error('Broken event forwarding');
      event.preventDefault();
      accepted.push(id); argumentTrust.push(e.isTrusted); unrelated.click();
      button.disabled = true;
      setTimeout(() => { button.textContent = 'Clipped'; }, 80);
    } else { ignored++; }
  };
  host.append(button); document.querySelector('main').append(host);
};
addCoupon(1); addCoupon(2);
const more = document.createElement('button'); more.textContent = 'Load more';
more.setAttribute('aria-label', 'Load More coupons and deals');
more.onclick = () => { addCoupon(3); more.remove(); };
document.querySelector('main').append(more);
document.querySelector('main button').click();
if (location.search === '?unsupported') Object.defineProperty(window, 'event', {...originalEvent, configurable:false});
</script></body></html>`;
const server = createServer((request, response) => {
  response.writeHead(200, { "Content-Type": "text/html" });
  response.end(fixture);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}/loyalty/coupons-deals`;
let socket;
const firefox = spawn(process.env.FIREFOX || "firefox", [
  "--headless", "--no-remote", "--profile", profile, "--remote-debugging-port", "0", "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });
const timeout = setTimeout(() => { console.error("Firefox test timed out"); firefox.kill(); }, 45000);
try {
  const endpoint = await new Promise((resolve, reject) => {
    let output = "";
    firefox.on("error", reject);
    firefox.on("exit", code => reject(Error(`Firefox exited ${code}: ${output}`)));
    firefox.stderr.on("data", chunk => {
      output += chunk;
      const match = output.match(/WebDriver BiDi listening on (ws:\/\/[^\s]+)/);
      if (match) resolve(match[1].replace(/\/$/, "") + "/session");
    });
  });
  socket = new WebSocket(endpoint);
  await once(socket, "open");
  let nextId = 0;
  const pending = new Map();
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.type === "error") request.reject(Error(`${message.error}: ${message.message}`));
    else request.resolve(message.result);
  });
  socket.addEventListener("close", () => {
    for (const request of pending.values()) request.reject(Error("Firefox disconnected"));
  });
  await send("session.new", { capabilities: {} });
  const { contexts } = await send("browsingContext.getTree");
  const context = contexts[0].context;
  const evaluate = async expression => {
    const result = await send("script.evaluate", { expression: `JSON.stringify(${expression})`, target: { context }, awaitPromise: true });
    if (result.type === "exception") throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.type === "undefined" ? undefined : JSON.parse(result.result.value);
  };
  const poll = async fn => {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const value = await fn();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error("Timed out: " + await evaluate("document.body.innerText"));
  };
  await send("webExtension.install", { extensionData: { type: "path", path: extension } });
  await send("browsingContext.navigate", { context, url: url + ".html", wait: "complete" });
  await poll(() => evaluate("document.getElementById('jewel-coupon-clipper')?.textContent.includes('Finished the available')"));
  assert.deepEqual(await evaluate("accepted"), [1, 2, 3]);
  assert.equal(await evaluate("ignored"), 1);
  assert.deepEqual(await evaluate("argumentTrust"), [false, false, false], "the actual events must remain untrusted");
  assert.deepEqual(await evaluate("unrelatedTrust"), [false, false, false], "unrelated events must not be modified");
  assert.equal(await evaluate("Object.getOwnPropertyDescriptor(window,'event').get === originalEvent.get"), true);
  assert.match(await evaluate("document.getElementById('jewel-coupon-clipper').textContent"), /Unconfirmed: 0/);
  console.log("PASS: Firefox extension clips three coupons and loads more; event arguments and unrelated clicks stay untrusted; window.event is restored.");

  await send("browsingContext.navigate", { context, url: url + ".html?stop", wait: "complete" });
  await poll(() => evaluate("document.getElementById('jewel-coupon-clipper')?.querySelector('button')?.textContent === 'Stop'"));
  await evaluate("document.getElementById('jewel-coupon-clipper').querySelector('button').click()");
  await poll(() => evaluate("document.getElementById('jewel-coupon-clipper')?.querySelector('button')?.textContent === 'Close'"));
  assert.ok((await evaluate("accepted.length")) < 3);
  assert.equal(await evaluate("Object.getOwnPropertyDescriptor(window,'event').get === originalEvent.get"), true);
  console.log("PASS: Stop interrupts Firefox clipping and leaves window.event intact.");

  await send("browsingContext.navigate", { context, url: url + "?unsupported", wait: "complete" });
  await poll(() => evaluate("document.getElementById('jewel-coupon-clipper')?.textContent.includes('does not support the coupon adapter')"));
  assert.deepEqual(await evaluate("accepted"), []);
  console.log("PASS: An unsupported window.event descriptor stops with an explanation.");
} finally {
  clearTimeout(timeout);
  socket?.close();
  if (firefox.exitCode === null) { firefox.kill(); await once(firefox, "exit"); }
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  rmSync(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
