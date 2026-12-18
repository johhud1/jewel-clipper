function createCouponClipper({ label, normalize, visible, enabled }) {
  const key = element => element.id || element.getAttribute("aria-describedby") || element;
  const isClip = element => {
    const text = label(element);
    const action = /^(?:(?:save )?\$?\d[\d.,]*(?:%| off)?\s+)?clip(?: (?:coupon|deal|offer))?(?:$| for\b)/i;
    // Stale accessibility labels must not override a completed or different action.
    if (/\b(?:clipped|unclip|unclipped|activate|remove|shop|add to|clip all)\b/i.test(text)) return false;
    return action.test(text) ||
      ((!text || /^[\W\d]+$/u.test(text)) && action.test(normalize(element.getAttribute("aria-label"))));
  };
  const isMore = element => visible(element) && enabled(element) &&
    (normalize(element.getAttribute("aria-label")).toLowerCase() === "load more coupons and deals" ||
     (element.matches(".coupon-grid-container .load-more") && /^load more$/i.test(label(element))));

  return {
    id: "jewel",
    name: "Jewel",
    selector: 'button, [role="button"], input[type="button"], a, [id^="couponAddBtn"]',
    key,
    isClip,
    diagnostics: () => ({ grids: document.querySelectorAll(".coupon-grid-container").length }),

    async loadMore(actions, { controls, click, report, waitFor, scroll }) {
      const more = actions.find(isMore);
      if (!more) return scroll();

      const oldButtons = new Set(actions.filter(isClip).map(key));
      const oldCount = document.querySelectorAll(".coupon-grid-offer").length;
      report("Loading more coupons…");
      if (!await click(more, () => isMore(more))) return { loaded: false };
      const loaded = await waitFor(() =>
        document.querySelectorAll(".coupon-grid-offer").length > oldCount ||
        controls().some(element => isClip(element) && !oldButtons.has(key(element))));
      return loaded ? { loaded } : { message: "Paused: loading did not reveal more coupons. Check the page, then rerun." };
    },
  };
}
