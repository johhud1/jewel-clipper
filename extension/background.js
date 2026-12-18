const running = new Set();
const starting = new Map();
const allowed = url => /^https:\/\/(www\.)?jewelosco\.com\/loyalty\/coupons-deals(?:\.html)?\/?(?:[?#]|$)/i.test(url || "");

async function showStatus(tabId, message, error = false) {
  const heading = `Jewel coupon clipper ${chrome.runtime.getManifest().version}`;
  console[error ? "error" : "info"](`[${heading}] tab ${tabId}: ${message}`);
  await chrome.scripting.executeScript({ target: { tabId }, func: (heading, message, error) => {
    console[error ? "error" : "info"](`[${heading}] ${message}`);
    document.getElementById("jewel-coupon-clipper")?.remove();
    const panel = document.createElement("div");
    panel.id = "jewel-coupon-clipper";
    panel.dataset.jewelStartup = "true";
    panel.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:2147483647;background:white;color:#18212b;border:2px solid #b82025;border-radius:10px;padding:16px;max-width:360px;font:14px/1.5 system-ui;box-shadow:0 4px 24px #0004";
    const status = document.createElement("div");
    status.setAttribute("role", error ? "alert" : "status");
    status.textContent = `${heading}: ${message}`;
    panel.append(status);
    if (error) {
      const close = document.createElement("button");
      close.textContent = "Close";
      close.type = "button";
      close.onclick = () => panel.remove();
      panel.append(close);
    }
    (document.body || document.documentElement).append(panel);
  }, args: [heading, message, error] });
}

async function showError(tabId, message) {
  await chrome.action.setBadgeText({ tabId, text: "!" }).catch(() => {});
  await chrome.action.setTitle({ tabId, title: message }).catch(() => {});
  try {
    await showStatus(tabId, message, true);
  } catch (injectionError) {
    // Injection can be denied too. An extension-owned page remains readable.
    console.error("[Jewel coupon clipper] Cannot display error in the tab:", injectionError);
    await chrome.tabs.create({ url: chrome.runtime.getURL("startup-error.html") + "#" + encodeURIComponent(
      `${message}\n\nChrome could not display this message in the page: ${injectionError.message}`
    ) });
  }
}

async function detach(tabId) {
  running.delete(tabId);
  // Also release a session left behind by a restarted service worker.
  await chrome.debugger.detach({ tabId }).catch(() => {});
  await chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
}

async function start(tab) {
  if (!Number.isInteger(tab?.id)) {
    console.error("[Jewel coupon clipper] The toolbar click did not identify a tab.");
    return;
  }
  if (starting.has(tab.id)) {
    starting.get(tab.id).cancelled = true;
    return;
  }
  const startup = { cancelled: false };
  starting.set(tab.id, startup);
  let stage = "checking the page";
  console.info(`[Jewel coupon clipper] Toolbar invoked for tab ${tab.id}.`);
  try {
    // Use the current tab URL, not a possibly stale event snapshot.
    tab = await chrome.tabs.get(tab.id);
    if (!allowed(tab.url)) {
      throw new Error("Open https://www.jewelosco.com/loyalty/coupons-deals, sign in, and click the extension again.");
    }
    const [probe] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
      const state = globalThis.__jewelCouponClipper;
      if (!state) return "idle";
      state.stop = true;
      return document.getElementById("jewel-coupon-clipper") ? "stopping" : "missing-panel";
    } });
    if (probe?.result === "stopping") {
      console.info(`[Jewel coupon clipper] Stop requested for tab ${tab.id}.`);
      if (!running.has(tab.id)) await detach(tab.id);
      return;
    }
    if (probe?.result === "missing-panel") {
      throw new Error("The previous run lost its progress panel. Refresh the Jewel tab and click the extension again.");
    }
    if (probe?.result !== "idle") throw new Error("Chrome did not respond to the page startup check. Refresh the tab and retry.");
    await detach(tab.id);
    if (startup.cancelled) return;
    stage = "connecting browser clicks";
    await showStatus(tab.id, "Starting: connecting browser clicks…");
    await chrome.debugger.attach({ tabId: tab.id }, "1.3");
    if (startup.cancelled) {
      await detach(tab.id);
      await showStatus(tab.id, "Startup cancelled. Click the extension again to start.", true);
      return;
    }
    running.add(tab.id);
    stage = "loading the clipping script";
    await chrome.action.setTitle({ tabId: tab.id, title: "Start/stop Jewel coupon clipper" });
    await chrome.action.setBadgeText({ tabId: tab.id, text: "ON" });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["driver.js", "clip-coupons.js"] });
    const [check] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: cancelled => {
      if (cancelled && globalThis.__jewelCouponClipper) globalThis.__jewelCouponClipper.stop = true;
      const panel = document.getElementById("jewel-coupon-clipper");
      return Boolean(panel && !panel.dataset.jewelStartup);
    }, args: [startup.cancelled] });
    if (!check?.result) throw new Error("The clipping script did not create its progress panel. Reload the extension in chrome://extensions, refresh the Jewel tab, and retry.");
    console.info(`[Jewel coupon clipper] Progress panel started in tab ${tab.id}.`);
  } catch (error) {
    await detach(tab.id);
    await showError(tab.id, `Could not start while ${stage}: ${error.message || String(error)}`);
  } finally {
    starting.delete(tab.id);
  }
}
chrome.action.onClicked.addListener(tab => {
  start(tab).catch(error => console.error("[Jewel coupon clipper] Startup error reporting failed:", error));
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const tabId = sender.tab?.id;
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !running.has(tabId) || !allowed(sender.url)) return;
  (async () => {
    if (message.type === "jewel-finished") {
      await detach(tabId);
      return;
    }
    if (message.type !== "jewel-click" || !Number.isFinite(message.x) || !Number.isFinite(message.y)) {
      throw new Error("Invalid click request.");
    }
    const tab = await chrome.tabs.get(tabId);
    if (!allowed(tab.url) || !tab.active) throw new Error("Keep the Jewel coupons tab active, then run again.");
    const target = { tabId };
    const position = { x: message.x, y: message.y };
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", { type: "mouseMoved", ...position });
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", { type: "mousePressed", button: "left", buttons: 1, clickCount: 1, ...position });
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", buttons: 0, clickCount: 1, ...position });
  })().then(() => respond({ ok: true }), error => respond({ ok: false, error: error.message }));
  return true;
});

chrome.debugger.onDetach.addListener(({ tabId }) => {
  running.delete(tabId);
  chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
  chrome.scripting.executeScript({ target: { tabId }, func: () => {
    if (globalThis.__jewelCouponClipper) globalThis.__jewelCouponClipper.stop = true;
  } }).catch(() => {});
});
chrome.tabs.onRemoved.addListener(tabId => { running.delete(tabId); });
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === "loading") {
    if (starting.has(tabId)) starting.get(tabId).cancelled = true;
    detach(tabId);
  }
});
