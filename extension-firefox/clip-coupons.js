(() => {
  "use strict";

  const SLOT = "__jewelCouponClipper";
  const PANEL = "jewel-coupon-clipper";
  const WAIT_LIMIT = 12000;
  const POLL_DELAY = 50;
  const IDLE_DELAY = 1500;
  const driver = globalThis.__jewelCouponDriver;

  const normalize = text => (text || "").replace(/\s+/g, " ").trim();
  const visible = element => element.isConnected && element.getClientRects().length > 0 &&
    !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
    getComputedStyle(element).visibility === "visible";
  const enabled = element => !element.matches(':disabled, [aria-disabled="true"]');
  const label = element => {
    const copy = element.cloneNode(true);
    // Icon titles and accessibility descriptions are not the visible action label.
    copy.querySelectorAll('svg, [hidden], [aria-hidden="true"], .sr-only, .visually-hidden').forEach(node => node.remove());
    return normalize(copy.textContent || element.value).replace(/^[+\uFF0B\u2702\uFE0F\s]+/u, "");
  };

  const clipper = createCouponClipper({ label, normalize, visible, enabled });
  const onCouponPage = () => couponSite(location.href) === clipper.id;
  if (!onCouponPage()) {
    alert("Open a supported digital coupons page and sign in first.");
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
  const { selector, key, isClip } = clipper;
  const controls = (query = selector) => [...document.querySelectorAll(query)]
    .filter(element => !panel.contains(element));
  const available = element => visible(element) && enabled(element) && isClip(element);
  const modal = () => [...document.querySelectorAll('[role="dialog"], [aria-modal="true"], .modal.show')].some(visible);
  const report = message => {
    status.textContent = `${clipper.name} coupon clipper: ${message} Clicked: ${clicked}. Unconfirmed: ${unconfirmed}.`;
  };
  const diagnostics = document.createElement("button");
  diagnostics.type = "button";
  diagnostics.textContent = "Show diagnostics";
  diagnostics.style.cssText = stop.style.cssText + ";margin-left:8px";
  diagnostics.onclick = () => {
    panel.querySelector("textarea")?.remove();
    const all = controls(`${selector}, button, [role="button"], input[type="button"], a`);
    const actions = controls();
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
      version: 7,
      site: clipper.id,
      clickMode: driver.mode || "browser",
      clicks: clickHistory,
      controls: all.length,
      ...clipper.diagnostics?.(),
      matchingLabels: actions.filter(isClip).length,
      available: actions.filter(available).length,
      frames: document.querySelectorAll("iframe").length,
      buttons: (related.length ? related : all.filter(visible)).slice(0, 40).map(element => ({
        tag: element.tagName, id: element.id, classes: String(element.className).slice(0, 160),
        text: normalize(element.innerText || element.textContent).slice(0, 160),
        label: label(element).slice(0, 160), ariaLabel: element.getAttribute("aria-label"),
        testId: element.dataset.testid, visible: visible(element), enabled: enabled(element),
        matches: element.matches(selector) && isClip(element),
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

  const click = (button, stillAvailable) =>
    driver.click(button, () => onCouponPage() && stillAvailable());

  // A site can click a pagination control or scroll to trigger lazy loading.
  const scroll = async target => {
    const before = controls().length;
    if (target) target.scrollIntoView({ block: "center", behavior: "instant" });
    else window.scrollTo(0, document.documentElement.scrollHeight);
    await sleep(IDLE_DELAY);
    return { loaded: controls().length > before };
  };
  const pagination = { controls, click, report, waitFor, scroll };

  (async () => {
    let idle = 0;
    let failures = 0;
    report("Starting…");
    try {
      while (!state.stop) {
        if (!onCouponPage()) {
          report("Stopped because you left the coupons page.");
          return;
        }
        if (modal()) {
          report("Paused. Resolve the open dialog, then click the extension icon again.");
          return;
        }
        const actions = controls();
        const button = actions.find(element => !attempted.has(key(element)) && available(element));
        if (button) {
          idle = 0;
          const couponKey = key(button);
          attempted.add(couponKey);
          const started = Date.now();
          await click(button, () =>
            button.matches(selector) && key(button) === couponKey && available(button));
          clicked++;
          const attempt = { couponKey: typeof couponKey === "string" ? couponKey : null, status: "waiting" };
          clickHistory.push(attempt);
          report("Clipping…");
          // A site can reuse the same button node for the next coupon after sorting.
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

        if (idle >= 3) {
          report(clicked ? "Finished the available clip buttons in this view. Refresh to verify saved coupons." :
            "No available clip buttons found. If coupons are visible, use Show diagnostics and share the text.");
          return;
        }
        const { loaded, message } = await clipper.loadMore(actions, pagination);
        if (state.stop) break;
        if (modal()) continue;
        if (message) {
          report(message);
          return;
        }
        idle = loaded ? 0 : idle + 1;
      }
      report("Stopped. Click the extension icon again to continue.");
    } catch (error) {
      console.error("Coupon clipper:", error);
      report(`Stopped: ${error.message || "check the page and rerun"}`);
    } finally {
      delete window[SLOT];
      stop.textContent = "Close";
      stop.onclick = () => panel.remove();
      await driver.finish().catch(console.error);
    }
  })();
})();
