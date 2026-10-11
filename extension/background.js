const running = new Set();
const allowed = url => /^https:\/\/(www\.)?jewelosco\.com\/loyalty\/coupons-deals\/?(?:[?#]|$)/i.test(url || "");

async function detach(tabId) {
  if (!running.delete(tabId)) return;
  await chrome.debugger.detach({ tabId }).catch(() => {});
  await chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
}

async function start(tab) {
  if (!allowed(tab.url)) {
    await chrome.action.setBadgeText({ tabId: tab.id, text: "Jewel" });
    await chrome.action.setTitle({ tabId: tab.id, title: "Open Jewel's coupons page and click here again." });
    return;
  }
  try {
    if (running.has(tab.id)) {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
        if (globalThis.__jewelCouponClipper) globalThis.__jewelCouponClipper.stop = true;
      } });
      return;
    }
    // Reserve the tab before awaiting attach, so a double click cannot start two runs.
    running.add(tab.id);
    await chrome.debugger.attach({ tabId: tab.id }, "1.3");
    await chrome.action.setBadgeText({ tabId: tab.id, text: "ON" });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["driver.js", "clip-coupons.js"] });
  } catch (error) {
    await detach(tab.id);
    await chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
    await chrome.action.setTitle({ tabId: tab.id, title: error.message });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: message => {
      alert("Jewel coupon clipper: " + message);
    }, args: [error.message] }).catch(() => {});
  }
}
chrome.action.onClicked.addListener(start);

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
  if (change.status === "loading") detach(tabId);
});
