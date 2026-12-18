function createCouponClipper({ label, normalize, visible }) {
  return {
    id: "marianos",
    name: "Mariano’s",
    selector: 'button[data-testid^="CouponActionButton-"], button.CouponActionButton',

    // A clipped coupon's inline confirmation is announced as a dialog.
    isInlineFeedback(element) {
      return element.matches('div[role="dialog"][data-testid="ButtonFeedbackSuccessMessage"]:not([aria-modal="true"])');
    },

    key(element) {
      return element.dataset.testid || element.closest('[data-testid^="CouponCard-"]')?.dataset.testid || element.id || element;
    },

    isClip(element) {
      const text = label(element);
      const aria = normalize(element.getAttribute("aria-label"));
      if (element.getAttribute("aria-pressed") === "true" || /^(?:unclip|clipped|remove|sign in)\b/i.test(aria)) return false;
      return /^clip(?: coupon)?$/i.test(text) || (!text && /^clip(?: coupon)?(?:$| for coupon:)/i.test(aria));
    },

    loadMore(actions, { scroll }) {
      if (actions.some(element => visible(element) && /^sign in to clip$/i.test(label(element)))) {
        return { message: "Sign in to Mariano’s, then click the extension icon again." };
      }
      // The last coupon triggers lazy loading, even when the whole batch is saved.
      return scroll(actions.findLast(visible));
    },
  };
}
