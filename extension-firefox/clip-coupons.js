(() => {
  "use strict";

  const SLOT = "__jewelCouponClipper";
  const PANEL = "jewel-coupon-clipper";
  const WAIT_LIMIT = 12000;
  const POLL_DELAY = 50;
  const IDLE_DELAY = 1500;
  const driver = globalThis.__jewelCouponDriver;

  if (!/^(www\.)?jewelosco\.com$/i.test(location.hostname) ||
      !/^\/loyalty\/coupons-deals(?:\.html)?\/?$/.test(location.pathname)) {
    alert("Open https://www.jewelosco.com/loyalty/coupons-deals and sign in first.");
    return;
  }
  if (window[SLOT]) {
    window[SLOT].stop = true;
    return;
  }

  document.getElementById(PANEL)?.remove();
  const state = { stop: false };
  window[SLOT] = state;
  const panel = document.createElement("div");
  panel.id = PANEL;
  panel.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:2147483647;background:#fff;color:#18212b;border:2px solid #b82025;border-radius:10px;padding:16px;max-width:340px;font:14px/1.5 system-ui;box-shadow:0 4px 24px #0004";
  const status = document.createElement("div");
  status.setAttribute("role", "status");
  const stop = document.createElement("button");
  stop.type = "button";
  stop.textContent = "Stop";
  stop.style.cssText = "margin-top:10px;padding:6px 16px;cursor:pointer";
  stop.onclick = () => { state.stop = true; };
  panel.append(status, stop);
  document.body.append(panel);

  let clicked = 0;
  let unconfirmed = 0;
  const attempted = new Set();
  const clickHistory = [];
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const normalize = text => (text || "").replace(/\s+/g, " ").trim();
  const visible = element => element.isConnected && element.getClientRects().length > 0 &&
    !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
    getComputedStyle(element).visibility === "visible";
  const enabled = element => !element.matches(':disabled, [aria-disabled="true"]');
  // Responsive layouts can contain several grids, including a hidden first grid.
  const controls = () => [...document.querySelectorAll('button, [role="button"], input[type="button"], a, [id^="couponAddBtn"]')]
    .filter(element => !panel.contains(element));
  const label = element => {
    const copy = element.cloneNode(true);
    // Icon titles and accessibility descriptions are not the visible action label.
    copy.querySelectorAll('svg, [hidden], [aria-hidden="true"], .sr-only, .visually-hidden').forEach(node => node.remove());
    return normalize(copy.textContent || element.value).replace(/^[+\uFF0B\u2702\uFE0F\s]+/u, "");
  };
  const isClip = element => {
    const text = label(element);
    const action = /^(?:(?:save )?\$?\d[\d.,]*(?:%| off)?\s+)?clip(?: (?:coupon|deal|offer))?(?:$| for\b)/i;
    // Stale accessibility labels must not override a completed or different action.
    if (/\b(?:clipped|unclip|unclipped|activate|remove|shop|add to|clip all)\b/i.test(text)) return false;
    return action.test(text) ||
      ((!text || /^[\W\d]+$/u.test(text)) && action.test(normalize(element.getAttribute("aria-label"))));
  };
  const key = element => element.id || element.getAttribute("aria-describedby") || element;
  const candidates = () => controls().filter(element => visible(element) && enabled(element) && isClip(element));
  const modal = () => [...document.querySelectorAll('[role="dialog"], [aria-modal="true"], .modal.show')].some(visible);
  const report = message => {
    status.textContent = `Jewel coupon clipper: ${message} Clicked: ${clicked}. Unconfirmed: ${unconfirmed}.`;
  };
  const diagnostics = document.createElement("button");
  diagnostics.type = "button";
  diagnostics.textContent = "Show diagnostics";
  diagnostics.style.cssText = stop.style.cssText + ";margin-left:8px";
  diagnostics.onclick = () => {
    panel.querySelector("textarea")?.remove();
    const all = controls();
    const related = all.filter(element => /clip|coupon/i.test(
      [element.id, element.className, label(element), element.getAttribute("aria-label")].join(" ")));
    const visibilityDetails = element => {
      const blockers = [];
      for (let node = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (node.matches('[hidden], [inert], [aria-hidden="true"]') ||
            style.display === "none" || style.visibility !== "visible") {
          blockers.push({
            tag: node.tagName, id: node.id, classes: String(node.className).slice(0, 160),
            hidden: node.hasAttribute("hidden"), inert: node.hasAttribute("inert"),
            ariaHidden: node.getAttribute("aria-hidden"), display: style.display,
            visibility: style.visibility,
          });
        }
      }
      return { rects: element.getClientRects().length, blockers };
    };
    const output = document.createElement("textarea");
    output.readOnly = true;
    output.setAttribute("aria-label", "Coupon button diagnostics; copy this text to share");
    output.style.cssText = "display:block;width:100%;height:180px;margin-top:10px;font:12px monospace";
    output.value = JSON.stringify({
      version: 6,
      clickMode: driver ? (driver.mode || "browser") : "script",
      clicks: clickHistory,
      controls: all.length,
      grids: document.querySelectorAll(".coupon-grid-container").length,
      matchingLabels: all.filter(isClip).length,
      available: candidates().length,
      frames: document.querySelectorAll("iframe").length,
      buttons: (related.length ? related : all.filter(visible)).slice(0, 40).map(element => ({
        tag: element.tagName, id: element.id, classes: String(element.className).slice(0, 160),
        text: normalize(element.innerText || element.textContent).slice(0, 160),
        label: label(element).slice(0, 160), ariaLabel: element.getAttribute("aria-label"),
        visible: visible(element), enabled: enabled(element), matches: isClip(element),
        visibilityDetails: visibilityDetails(element),
      })),
    }, null, 2);
    panel.append(output);
    output.focus();
    output.select();
  };
  panel.append(diagnostics);
  const waitFor = async predicate => {
    const deadline = Date.now() + WAIT_LIMIT;
    while (!state.stop && !modal() && Date.now() < deadline) {
      if (predicate()) return true;
      await sleep(POLL_DELAY);
    }
    return false;
  };

  (async () => {
    let idle = 0;
    let failures = 0;
    report("Starting…");
    try {
      while (!state.stop) {
        if (modal()) {
          report("Paused. Resolve the open dialog, then run the bookmark again.");
          return;
        }
        const button = candidates().find(element => !attempted.has(key(element)));
        if (button) {
          // This component's handler explicitly requires event.isTrusted.
          if (!driver && button.closest("loyalty-card-action-buttons")) {
            report("Jewel ignores scripted clicks on these coupons. Use a browser extension included with this project.");
            return;
          }
          idle = 0;
          const couponKey = key(button);
          attempted.add(couponKey);
          const started = Date.now();
          if (driver) await driver.click(button);
          else button.click();
          clicked++;
          const attempt = { couponKey: typeof couponKey === "string" ? couponKey : null, status: "waiting" };
          clickHistory.push(attempt);
          report("Clipping…");
          // Jewel can reuse the same button node for the NEXT coupon after sorting.
          // Re-query the original coupon's identity, including replacement nodes.
          // A disabled button still labelled Clip is pending, not confirmation.
          const changed = await waitFor(() => !controls().some(element =>
            key(element) === couponKey && isClip(element) && (element === button || visible(element))));
          attempt.status = changed ? "page-updated" : "unconfirmed";
          attempt.elapsedMs = Date.now() - started;
          attempt.buttonKeyAfter = typeof key(button) === "string" ? key(button) : null;
          if (!changed) {
            unconfirmed++;
            failures++;
          } else {
            failures = 0;
          }
          if (state.stop) break;
          if (modal()) continue;
          if (failures >= 3) {
            report("Paused after three unconfirmed clicks. Check sign-in or site errors, then rerun.");
            return;
          }
          continue;
        }

        const more = controls().find(element => visible(element) && enabled(element) &&
          (normalize(element.getAttribute("aria-label")).toLowerCase() === "load more coupons and deals" ||
           (element.matches(".coupon-grid-container .load-more") && /^load more$/i.test(label(element)))));
        if (more) {
          const oldButtons = new Set(controls().filter(isClip).map(key));
          const oldCount = document.querySelectorAll(".coupon-grid-offer").length;
          report("Loading more coupons…");
          if (driver) await driver.click(more);
          else more.click();
          const loaded = await waitFor(() =>
            document.querySelectorAll(".coupon-grid-offer").length > oldCount ||
            controls().some(element => isClip(element) && !oldButtons.has(key(element))));
          if (state.stop) break;
          if (modal()) continue;
          if (!loaded) {
            report("Paused: loading did not reveal more coupons. Check the page, then rerun.");
            return;
          }
          idle = 0;
          continue;
        }

        // Allow late rendering and scroll-triggered loading before deciding to finish.
        if (++idle >= 4) {
          report(clicked ? "Finished the available clip buttons in this view. Refresh to verify saved coupons." :
            "No available clip buttons found. If coupons are visible, use Show diagnostics and share the text.");
          return;
        }
        window.scrollTo(0, document.documentElement.scrollHeight);
        await sleep(IDLE_DELAY);
      }
      report("Stopped. Run the bookmark again to continue.");
    } catch (error) {
      console.error("Jewel coupon clipper:", error);
      report(`Stopped: ${error.message || "check the page and rerun"}`);
    } finally {
      delete window[SLOT];
      stop.textContent = "Close";
      stop.onclick = () => panel.remove();
      if (driver) await driver.finish().catch(console.error);
    }
  })();
})();
