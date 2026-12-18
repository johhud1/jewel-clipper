// Runs in the extension's isolated world, inaccessible to page JavaScript.
globalThis.__jewelCouponDriver = {
  async click(button, stillAvailable) {
    button.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    // Let scroll/layout settle for one frame; the timer also handles a hidden tab.
    await new Promise(resolve => {
      const timer = setTimeout(done, 100);
      const frame = requestAnimationFrame(done);
      function done() {
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        resolve();
      }
    });
    if (globalThis.__jewelCouponClipper?.stop) throw new Error("Stopped by user.");
    if (!button.isConnected || button.matches(':disabled, [aria-disabled="true"]') ||
        (stillAvailable && !stillAvailable())) {
      throw new Error("The coupon changed before clicking. Run the extension again.");
    }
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
