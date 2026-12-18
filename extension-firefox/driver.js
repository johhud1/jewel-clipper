// Only Jewel needs the MAIN-world adapter. Other sites use ordinary DOM clicks.
globalThis.__jewelCouponDriver = {
  mode: couponSite(location.href) === "jewel" ? "firefox-site-adapter" : "firefox-click",
  async click(button) {
    if (this.mode === "firefox-click") {
      if (document.hidden) throw new Error("Keep the coupons tab active, then run again.");
      const rect = button.getBoundingClientRect();
      if (!button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))) {
        throw new Error("Something covers the coupon button. Close the overlay and run again.");
      }
      button.click();
      return;
    }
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
