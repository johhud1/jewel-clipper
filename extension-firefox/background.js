const running = new Set();
const allowed = url => /^https:\/\/(www\.)?jewelosco\.com\/loyalty\/coupons-deals(?:\.html)?\/?(?:[?#]|$)/i.test(url || "");

// Serialized by scripting.executeScript into the page's MAIN world.
// Jewel reads global window.event rather than its handler's event argument.
// This adapter only affects that global read during this one synchronous click.
function clickInPage(token) {
  if (!/^[a-f0-9-]{36}$/i.test(token)) throw new Error("Invalid coupon target.");
  const button = document.querySelector(`[data-jewel-clip-target="${token}"]`);
  if (!button || !button.matches('button, [role="button"], a, input[type="button"]') ||
      button.matches(':disabled, [aria-disabled="true"]') ||
      button.closest('[hidden], [inert], [aria-hidden="true"]') ||
      !button.getClientRects().length || getComputedStyle(button).visibility !== "visible") {
    throw new Error("The coupon is no longer available. Run the extension again.");
  }
  const copy = button.cloneNode(true);
  copy.querySelectorAll('svg, [hidden], [aria-hidden="true"], .sr-only, .visually-hidden').forEach(node => node.remove());
  const text = (copy.textContent || button.value || "").replace(/\s+/g, " ").trim().replace(/^[+\uFF0B\u2702\uFE0F\s]+/u, "");
  const aria = (button.getAttribute("aria-label") || "").trim();
  const clip = /^(?:(?:save )?\$?\d[\d.,]*(?:%| off)?\s+)?clip(?: (?:coupon|deal|offer))?(?:$| for\b)/i;
  const isClip = !/\b(?:clipped|unclip|unclipped|activate|remove|shop|add to|clip all)\b/i.test(text) &&
    (clip.test(text) || ((!text || /^[\W\d]+$/u.test(text)) && clip.test(aria)));
  const isMore = /^load more coupons and deals$/i.test(aria) ||
    (button.matches(".coupon-grid-container .load-more") && /^load more$/i.test(text));
  if (!isClip && !isMore) throw new Error("The selected control is no longer a coupon action.");
  const rect = button.getBoundingClientRect();
  if (!button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))) {
    throw new Error("Something covers the coupon button. Close the overlay and run again.");
  }
  if (!isClip || !button.closest("loyalty-card-action-buttons")) {
    button.click();
    return;
  }
  const original = Object.getOwnPropertyDescriptor(window, "event");
  if (!original?.configurable || typeof original.get !== "function") {
    throw new Error("This Firefox page does not support the coupon adapter.");
  }
  try {
    Object.defineProperty(window, "event", {
      ...original,
      get() {
        const current = original.get.call(window);
        if (!current || current.type !== "click" || current.target !== button || current.isTrusted) return current;
        return new Proxy(current, {
          get(target, property) {
            if (property === "isTrusted") return true;
            const value = Reflect.get(target, property, target);
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
      },
    });
    button.click();
  } finally {
    Object.defineProperty(window, "event", original);
  }
}

async function start(tab) {
  if (!allowed(tab.url)) {
    await browser.action.setBadgeText({ tabId: tab.id, text: "Jewel" });
    await browser.action.setTitle({ tabId: tab.id, title: "Open Jewel's coupons page and click here again." });
    return;
  }
  try {
    if (running.has(tab.id)) {
      await browser.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
        if (globalThis.__jewelCouponClipper) globalThis.__jewelCouponClipper.stop = true;
      } });
      return;
    }
    running.add(tab.id);
    await browser.action.setTitle({ tabId: tab.id, title: null });
    await browser.action.setBadgeText({ tabId: tab.id, text: "ON" });
    await browser.scripting.executeScript({ target: { tabId: tab.id }, files: ["driver.js", "clip-coupons.js"] });
  } catch (error) {
    running.delete(tab.id);
    await browser.action.setBadgeText({ tabId: tab.id, text: "!" });
    await browser.action.setTitle({ tabId: tab.id, title: error.message });
    await browser.scripting.executeScript({ target: { tabId: tab.id }, func: message => {
      alert("Jewel coupon clipper: " + message);
    }, args: [error.message] }).catch(() => {});
  }
}
browser.action.onClicked.addListener(start);

browser.runtime.onMessage.addListener((message, sender) => {
  if (!["jewel-click", "jewel-finished"].includes(message.type)) return;
  const tabId = sender.tab?.id;
  if (sender.id !== browser.runtime.id || sender.frameId !== 0 || !running.has(tabId) || !allowed(sender.url)) return;
  return (async () => {
    if (message.type === "jewel-finished") {
      running.delete(tabId);
      await browser.action.setBadgeText({ tabId, text: "" });
    } else {
      const tab = await browser.tabs.get(tabId);
      if (!allowed(tab.url) || !tab.active) throw new Error("Keep the Jewel coupons tab active, then run again.");
      const [result] = await browser.scripting.executeScript({
        target: { tabId }, world: "MAIN", func: clickInPage, args: [message.token],
      });
      if (!result || result.error) throw new Error(result?.error?.message || "The Firefox coupon adapter failed.");
    }
    return { ok: true };
  })().catch(error => ({ ok: false, error: error.message }));
});
browser.tabs.onRemoved.addListener(tabId => { running.delete(tabId); });
browser.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === "loading") {
    running.delete(tabId);
    browser.action.setBadgeText({ tabId, text: "" }).catch(() => {});
  }
});
