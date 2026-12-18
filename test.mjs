import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";

const sites = readFileSync(new URL("./sites.js", import.meta.url), "utf8");
const { couponSite, couponScripts } = runInNewContext(sites + "\n({ couponSite, couponScripts })");
assert.equal(couponSite("https://www.jewelosco.com/loyalty/coupons-deals.html"), "jewel");
assert.equal(couponSite("https://www.marianos.com/savings/cl/coupons/"), "marianos");
assert.equal(couponSite("https://marianos.com/savings/cl/coupons?sort=new#all"), "marianos");
for (const url of [
  "http://www.marianos.com/savings/cl/coupons/",
  "https://www.marianos.com.example.org/savings/cl/coupons/",
  "https://www.marianos.com/savings/cl/coupons/details",
  "https://www.marianos.com/loyalty/coupons-deals",
  "https://www.jewelosco.com/savings/cl/coupons/",
]) assert.equal(couponSite(url), null, url);

for (const id of ["jewel", "marianos"]) {
  const files = couponScripts(id).filter(file => file.startsWith("clippers/"));
  assert.deepEqual([...files], [`clippers/${id}.js`]);
}

const source = couponScripts("jewel")
  .filter(file => file !== "driver.js")
  .map(file => readFileSync(new URL(file, import.meta.url), "utf8"))
  .join("\n");
const testSource = source
  .replaceAll("location.href", '"https://www.jewelosco.com/loyalty/coupons-deals"')
  .replace("WAIT_LIMIT = 12000", "WAIT_LIMIT = 100")
  .replace("DIALOG_WAIT = 5000", "DIALOG_WAIT = 80")
  .replace("POLL_DELAY = 50", "POLL_DELAY = 5")
  .replace("IDLE_DELAY = 1500", "IDLE_DELAY = 10");

async function browserTests(source, testSource) {
  // The browser-specific suites exercise the real extension drivers.
  const targets = [];
  window.__jewelCouponDriver = {
    async click(button) { targets.push(button); button.click(); },
    async finish() {},
  };
  const results = [];
  const check = (condition, message) => { if (!condition) throw Error(message); };
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const run = () => (0, eval)(testSource);
  const finish = async () => {
    for (let i = 0; i < 400 && window.__jewelCouponClipper; i++) await delay(5);
    check(!window.__jewelCouponClipper, "run did not finish");
    return document.getElementById("jewel-coupon-clipper").textContent;
  };
  const reset = () => {
    targets.length = 0;
    document.body.innerHTML = '<main class="coupon-grid-container"></main>';
  };
  const coupon = (id, text = "Clip Coupon", onClick) => {
    const card = document.createElement("div");
    card.className = "coupon-grid-offer";
    const button = document.createElement("button");
    button.id = id;
    button.textContent = text;
    button.onclick = onClick || (() => { button.textContent = "Clipped"; });
    card.append(button);
    document.querySelector("main").append(card);
    return button;
  };
  const test = async (name, fn) => { reset(); await fn(); results.push(name); };

  try {
    await test("rejects unrelated pages", async () => {
      let alerts = 0;
      window.alert = () => alerts++;
      (0, eval)(source);
      check(alerts === 1 && !window.__jewelCouponClipper, "host guard failed");
    });
    await test("clips only available coupon actions", async () => {
      let clicks = 0;
      for (const text of ["Clip Coupon", "Clip Deal", "Clip Offer", "Clip"]) {
        const button = coupon(text, text, () => { clicks++; button.textContent = "Clipped"; });
      }
      for (const text of ["Clipped", "Unclip", "Add to Cart", "Activate", "Clip all", "Add to List"]) {
        const button = coupon(text, text, () => { throw Error("clicked " + text); });
        button.setAttribute("aria-label", "Clip Coupon for item");
      }
      coupon("hidden").style.display = "none";
      coupon("disabled").disabled = true;
      coupon("aria-disabled").setAttribute("aria-disabled", "true");
      run();
      check((await finish()).includes("Clicked: 4") && clicks === 4, "wrong click count");
    });
    await test("loads multiple delayed coupon batches", async () => {
      coupon("initial");
      let batches = 0;
      const more = document.createElement("button");
      more.textContent = "Load more";
      more.setAttribute("aria-label", "Load More coupons and deals");
      more.onclick = () => {
        batches++;
        more.disabled = true;
        setTimeout(() => {
          coupon("batch" + batches);
          more.disabled = false;
          if (batches === 2) more.remove();
        }, 20);
      };
      document.querySelector("main").append(more);
      run();
      check((await finish()).includes("Clicked: 3") && batches === 2, "pagination failed");
    });
    await test("finds coupons after a hidden first grid and outside grids", async () => {
      const hiddenGrid = document.createElement("div");
      hiddenGrid.className = "coupon-grid-container";
      hiddenGrid.style.display = "none";
      hiddenGrid.innerHTML = '<button>Clip Coupon</button>';
      document.body.prepend(hiddenGrid);
      coupon("visible-grid");
      const outside = coupon("outside-grid");
      document.body.append(outside.parentElement);
      run();
      check((await finish()).includes("Clicked: 2"), "limited search to the first grid");
    });
    await test("passes Jewel's coupon button to the extension driver", async () => {
      document.querySelector("main").innerHTML = `<loyalty-card-al-v1 class="col-12 col-sm-12 col-md-6 col-lg-4 coupon-grid-offer px-2"><div role="region" class="coupon-card card mr-auto ml-auto ml-md-0 mw-100"><loyalty-card-action-buttons _ngcontent-ng-c2218447695="" _nghost-ng-c1636218776=""><button _ngcontent-ng-c1636218776="" type="button" class="btn btn-md btn-primary w-100 p-0 couponBtn-size" id="couponAddBtn53774946" aria-describedby="coupon-price-53774946 coupon-title-53774946 coupon-description-53774946" aria-label="$10.00 off Clip Coupon"> Clip Coupon </button><!----><!----><!----><!----><!----><!----><!----><!----></loyalty-card-action-buttons></div></loyalty-card-al-v1>`;
      const button = document.getElementById("couponAddBtn53774946");
      button.onclick = () => { button.textContent = "Clipped"; };
      run();
      await finish();
      check(targets.length === 1 && targets[0] === button, "wrong coupon target");
    });
    await test("recognizes decorated labels and coupon links", async () => {
      coupon("decorated").innerHTML = '<svg><title>Scissors icon</title></svg> + Clip Coupon <span class="sr-only">Save $2 on coffee</span>';
      const iconOnly = coupon("icon-only", "");
      iconOnly.innerHTML = '<svg><title>Scissors</title></svg>';
      iconOnly.setAttribute("aria-label", "$2.00 Clip Coupon");
      coupon("description", "Clip Deal for coffee");
      const link = document.createElement("a");
      link.href = "#coupon";
      link.textContent = "Clip Coupon";
      link.onclick = event => { event.preventDefault(); link.textContent = "Clipped"; };
      document.querySelector("main").append(link);
      run();
      check((await finish()).includes("Clicked: 4"), "missed a decorated coupon action");
    });
    await test("diagnostics expose unmatched labels without clicking", async () => {
      coupon("unknown", "Save this coupon", () => { throw Error("unknown action clicked"); });
      run();
      await finish();
      const panel = document.getElementById("jewel-coupon-clipper");
      [...panel.querySelectorAll("button")].find(button => button.textContent === "Show diagnostics").click();
      const data = JSON.parse(panel.querySelector("textarea").value);
      check(data.available === 0 && data.buttons.some(button => button.text === "Save this coupon" && !button.matches), "missing diagnostic details");
    });
    await test("diagnostics identify the ancestor excluding a matching button", async () => {
      coupon("blocked", "Clip Coupon", () => { throw Error("blocked coupon clicked"); });
      document.querySelector("main").setAttribute("aria-hidden", "true");
      run();
      await finish();
      const panel = document.getElementById("jewel-coupon-clipper");
      [...panel.querySelectorAll("button")].find(button => button.textContent === "Show diagnostics").click();
      const data = JSON.parse(panel.querySelector("textarea").value);
      const button = data.buttons.find(button => button.id === "blocked");
      check(data.matchingLabels === 1 && data.available === 0 && button.matches && !button.visible, "wrong matching diagnosis");
      check(button.visibilityDetails.blockers.some(node => node.tag === "MAIN" && node.ariaHidden === "true"), "missing ancestor diagnosis");
    });
    await test("does not retry a rerendered coupon ID", async () => {
      let clicks = 0;
      const button = coupon("same-id", "Clip Coupon", () => {
        clicks++;
        button.remove();
        coupon("same-id", "Clip Coupon", () => clicks++);
      });
      run();
      await finish();
      check(clicks === 1, "retried the same coupon");
    });
    await test("follows coupon IDs when the site recycles a button element", async () => {
      const clickedIds = [];
      const button = coupon("couponAddBtn1", "Clip Coupon", () => {
        clickedIds.push(button.id);
        if (clickedIds.length < 5) button.id = "couponAddBtn" + (clickedIds.length + 1);
        else button.textContent = "Clipped";
      });
      button.setAttribute("aria-label", "$10.00 off Clip Coupon");
      run();
      const message = await finish();
      check(message.includes("Clicked: 5") && message.includes("Unconfirmed: 0"), message);
      check(new Set(clickedIds).size === 5, "clicked a coupon more than once");
    });
    await test("does not confirm a coupon merely moved onto a different element", async () => {
      const button = coupon("couponAddBtn-original", "Clip Coupon", () => {
        button.id = "couponAddBtn-recycled";
        button.textContent = "Clipped";
        coupon("couponAddBtn-original", "Clip Coupon", () => {});
      });
      run();
      const message = await finish();
      check(message.includes("Clicked: 1") && message.includes("Unconfirmed: 1"), message);
    });
    await test("stops after three unconfirmed clicks", async () => {
      for (let i = 0; i < 4; i++) coupon("failed" + i, "Clip Coupon", () => {});
      run();
      const message = await finish();
      check(message.includes("three unconfirmed") && message.includes("Clicked: 3") && message.includes("Unconfirmed: 3"), message);
    });
    await test("ignores invisible dialog containers", async () => {
      for (const style of ["opacity:0", "position:fixed;left:-200vw", "width:0;height:0;overflow:hidden"]) {
        const modal = document.createElement("div");
        modal.setAttribute("role", "dialog");
        modal.style.cssText = style;
        modal.textContent = "Hidden";
        document.body.append(modal);
      }
      coupon("available");
      run();
      const message = await finish();
      check(message.includes("Clicked: 1") && !message.includes("Paused"), message);
    });
    await test("pauses for a persistent dialog and records its identity", async () => {
      coupon("dialog", "Clip Coupon", () => {
        const modal = document.createElement("div");
        modal.setAttribute("role", "dialog");
        modal.dataset.testid = "login-modal";
        modal.textContent = "Sign in";
        document.body.append(modal);
      });
      coupon("untouched");
      run();
      const message = await finish();
      check(message.includes("Resolve the open dialog") && message.includes("Clicked: 1"), message);
      const panel = document.getElementById("jewel-coupon-clipper");
      [...panel.querySelectorAll("button")].find(button => button.textContent === "Show diagnostics").click();
      const { lastDialog } = JSON.parse(panel.querySelector("textarea").value);
      check(lastDialog.testId === "login-modal" && lastDialog.couponKey === "dialog" && !lastDialog.cleared,
        "missing blocking dialog diagnostics");
    });
    await test("rechecks a replacement button before dispatch", async () => {
      const stale = coupon("same-offer");
      let replacement;
      stale.scrollIntoView = () => {
        stale.remove();
        replacement = coupon("same-offer");
      };
      run();
      const message = await finish();
      check(targets.length === 1 && targets[0] === replacement && message.includes("Clicked: 1"), message);
    });
    await test("never clicks a button that changes to Unclip during scroll", async () => {
      const stale = coupon("changed");
      stale.scrollIntoView = () => { stale.textContent = "Unclip"; };
      const next = coupon("next");
      run();
      const message = await finish();
      check(targets.length === 1 && targets[0] === next, message);
    });
    await test("bounds retries when the page keeps changing", async () => {
      const add = () => {
        const button = coupon("unstable");
        button.scrollIntoView = () => { button.remove(); add(); };
      };
      add();
      run();
      const message = await finish();
      check(!targets.length && message.includes("page keeps changing"), message);
    });
    await test("second invocation stops the active run before dispatch", async () => {
      coupon("first");
      coupon("second");
      run(); run();
      const message = await finish();
      check(message.includes("Stopped.") && message.includes("Clicked: 0"), message);
    });
    await test("load timeout ends without repeatedly clicking", async () => {
      const more = coupon("load", "Load more", () => {});
      more.setAttribute("aria-label", "Load More coupons and deals");
      run();
      check((await finish()).includes("loading did not reveal"), "load timeout failed");
    });
    await test("empty page gives sign-in and filter guidance", async () => {
      run();
      check((await finish()).includes("No available clip buttons"), "missing empty state");
    });
    document.body.textContent = "TEST_PASS " + JSON.stringify(results);
  } catch (error) {
    document.body.textContent = "TEST_FAIL " + error.stack;
  }
}

const directory = mkdtempSync(join(tmpdir(), "jewel-clipper-test-"));
try {
  const fixture = join(directory, "fixture.html");
  writeFileSync(fixture, `<!doctype html><html><body><script>(${browserTests.toString()})(${JSON.stringify(source)}, ${JSON.stringify(testSource)})</script></body></html>`);
  const result = spawnSync(process.env.CHROMIUM || "chromium", [
    "--headless", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
    "--no-first-run", "--disable-background-networking", `--user-data-dir=${directory}/profile`,
    "--virtual-time-budget=15000", "--dump-dom", `file://${fixture}`,
  ], { encoding: "utf8", timeout: 30000, maxBuffer: 1024 * 1024 });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  const output = result.stdout.match(/<body>([\s\S]*?)<\/body>/)?.[1] || result.stdout;
  assert.ok(output.startsWith("TEST_PASS"), output + "\n" + result.stderr);
  console.log(output);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
