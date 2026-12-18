// Runs in the extension's isolated world, inaccessible to page JavaScript.
globalThis.__jewelCouponDriver = {
  async click(button) {
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    if (!button.contains(document.elementFromPoint(x, y))) {
      throw new Error("Something covers the coupon button. Close the overlay and run again.");
    }
    const response = await chrome.runtime.sendMessage({ type: "jewel-click", x, y });
    if (!response?.ok) throw new Error(response?.error || "The browser click failed.");
  },
  async finish() {
    await chrome.runtime.sendMessage({ type: "jewel-finished" });
  },
};
