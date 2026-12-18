(() => {
  "use strict";

  const SLOT = "__jewelCouponClipper";
  const PANEL = "jewel-coupon-clipper";
  const WAIT_LIMIT = 12000;
  const DIALOG_WAIT = 5000;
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
  const state = { stop: false, pause: null };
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
  let lastTargetChange = null;
  let consecutiveChanges = 0;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const { selector, key, isClip } = clipper;
  const controls = (query = selector) => [...document.querySelectorAll(query)]
    .filter(element => !panel.contains(element));
  const available = element => visible(element) && enabled(element) && isClip(element);
  const report = message => {
    status.textContent = `${clipper.name} coupon clipper: ${message} Clicked: ${clicked}. Unconfirmed: ${unconfirmed}.`;
  };
  const dialogSelector = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], .modal.show';
  const blockingDialog = () => [...document.querySelectorAll(dialogSelector)].find(element => {
    if (!visible(element)) return false;
    // A native modal blocks the page even during its opening animation.
    if (element.matches(":modal")) return true;
    if (clipper.isInlineFeedback?.(element)) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight &&
      rect.right > 0 && rect.left < innerWidth && element.checkVisibility?.({ checkOpacity: true }) !== false;
  });
  let lastDialog = null;
  // Never click through a prompt. Allow temporary overlays to disappear on their own.
  const ready = async () => {
    if (state.stop || state.pause) return false;
    let dialog = blockingDialog();
    if (dialog && onCouponPage()) {
      const started = Date.now();
      report("Waiting for a dialog to close…");
      do {
        lastDialog = {
          tag: dialog.tagName, id: dialog.id, classes: String(dialog.className).slice(0, 160),
          role: dialog.getAttribute("role"), testId: dialog.dataset.testid,
          ariaModal: dialog.getAttribute("aria-modal"), couponKey: clickHistory.at(-1)?.couponKey,
        };
        await sleep(POLL_DELAY);
        dialog = blockingDialog();
      } while (dialog && !state.stop && onCouponPage() && Date.now() - started < DIALOG_WAIT);
      lastDialog.elapsedMs = Date.now() - started;
      lastDialog.cleared = !dialog;
      if (dialog) state.pause = "Paused. Resolve the open dialog, then click the extension icon again.";
      else report("Clipping…");
    }
    if (!onCouponPage()) state.pause = "Stopped because you left the coupons page.";
    return !state.stop && !state.pause;
  };
  const diagnostics = document.createElement("button");
  diagnostics.type = "button";
  diagnostics.textContent = "Show diagnostics";
  diagnostics.style.cssText = stop.style.cssText + ";margin-left:8px";
  diagnostics.onclick = () => {
    panel.querySelector("textarea")?.remove();
    const all = controls(`${selector}, button, [role="button"], input[type="button"], a`);
    const actions = controls();
    const remaining = actions.filter(available);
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
      version: 9,
      site: clipper.id,
      progress: status.textContent,
      clickMode: driver.mode || "browser",
      clicks: clickHistory,
      lastDialog,
      lastTargetChange,
      controls: all.length,
      ...clipper.diagnostics?.(),
      matchingLabels: actions.filter(isClip).length,
      available: remaining.length,
      frames: document.querySelectorAll("iframe").length,
      buttons: [...new Set([...remaining, ...(related.length ? related : all.filter(visible))])].slice(0, 40).map(element => ({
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
    while (Date.now() < deadline && await ready()) {
      if (predicate()) return true;
      await sleep(POLL_DELAY);
    }
    return false;
  };

  // A scroll can replace the selected node. Only retry before dispatch, when
  // we know no click was sent. The next pass selects from the current DOM.
  const click = async (button, stillAvailable) => {
    const originalKey = key(button);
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
    if (!await ready()) return false;
    if (!button.isConnected || !stillAvailable()) {
      consecutiveChanges++;
      lastTargetChange = {
        couponKey: typeof originalKey === "string" ? originalKey : null,
        connected: button.isConnected, visible: visible(button), enabled: enabled(button),
        sameKey: key(button) === originalKey, consecutiveChanges,
      };
      if (consecutiveChanges >= 8) {
        state.pause = "Paused. The page keeps changing. Wait for it to settle, then run again.";
      } else {
        report("Coupon changed. Checking the page again…");
        await sleep(POLL_DELAY * consecutiveChanges);
      }
      return false;
    }
    await driver.click(button);
    consecutiveChanges = 0;
    return true;
  };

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
      while (await ready()) {
        const actions = controls();
        const button = actions.find(element => !attempted.has(key(element)) && available(element));
        if (button) {
          idle = 0;
          const couponKey = key(button);
          const started = Date.now();
          const sent = await click(button, () =>
            button.matches(selector) && key(button) === couponKey && available(button));
          if (!sent) continue;
          attempted.add(couponKey);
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
          if (state.stop || state.pause) break;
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
        if (state.stop || state.pause) break;
        if (message) {
          report(message);
          return;
        }
        idle = loaded ? 0 : idle + 1;
      }
      report(state.stop ? "Stopped. Click the extension icon again to continue." : state.pause);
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
