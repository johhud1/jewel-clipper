// Only the selected DOM element is marked; no extension APIs are exposed to the page.
globalThis.__jewelCouponDriver = {
  mode: "firefox-site-adapter",
  async click(button) {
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
    const token = crypto.randomUUID();
    button.setAttribute("data-jewel-clip-target", token);
    try {
      const response = await browser.runtime.sendMessage({ type: "jewel-click", token });
      if (!response?.ok) throw new Error(response?.error || "The Firefox coupon adapter failed.");
    } finally {
      button.removeAttribute("data-jewel-clip-target");
    }
  },
  async finish() {
    await browser.runtime.sendMessage({ type: "jewel-finished" });
  },
};
