# Jewel-Osco coupon clipper

Jewel's current `loyalty-card-action-buttons` component checks global `window.event.isTrusted` before clipping a coupon. A bookmarklet's `.click()` produces an untrusted event, so the site ignores it. The original fixture tests covered the markup but missed this event handler requirement. The Chrome/Edge extension generates browser-level mouse input. The Firefox extension uses a scoped adapter for this particular handler.

## Install in Chrome or Edge

1. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
2. Click **Load unpacked** and select this project's **extension** folder.
3. Visit https://www.jewelosco.com/loyalty/coupons-deals and sign in. Clear search/category filters and let the coupons load.
4. Click **Jewel Coupon Clipper** in the browser's extensions menu. Keep the Jewel tab active while it scrolls, clicks coupons, and loads additional batches.
5. Refresh afterward to verify saved coupons.

The extension needs `activeTab` and `scripting` to run when invoked, and `debugger` to send browser-level clicks. Chrome displays a debugging banner while attached. It detaches when finished, stopped, or the page navigates. It uses your signed-in page without handling credentials or calling private Jewel APIs. It runs locally; diagnostic output is not transmitted.

Coupons are processed sequentially without an extra pause after a successful page update. The script checks for updates every 50 ms and gives scrolling one animation frame to settle (with a 100 ms fallback if the tab stops rendering). The 12-second timeout remains an upper limit for an unresponsive coupon, not a fixed delay. Jewel's response time determines most of the remaining wait. If another overlay covers a button, it stops with an explanation. After code changes, run `node build.mjs`, then click **Reload** on the extension's card in the extensions page and refresh the Jewel tab.

Browser input uses the [Chrome debugger API](https://developer.chrome.com/docs/extensions/reference/api/debugger).

## Install in Firefox

Requires desktop Firefox 128 or later.

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and select **extension-firefox/manifest.json** from this project.
3. Open Jewel's coupons page, sign in, clear filters, and click **Jewel Coupon Clipper for Firefox** in the extensions menu. Keep that tab active.
4. Use the same progress panel and **Stop** button as the Chrome version. Refresh afterward to verify saved coupons.

Firefox's [temporary installation](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) lasts until Firefox restarts. For a permanent installation in standard Firefox, the add-on must be signed by Mozilla; this project provides unsigned source. To update the temporary installation, run `node build.mjs`, click **Reload** in `about:debugging`, and refresh the Jewel tab.

The Firefox extension requests only `activeTab` and `scripting`. It runs a small function in the page's [MAIN execution world](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/scripting/ExecutionWorld). During a selected coupon's synchronous click, it temporarily makes the global `window.event` read pass Jewel's check, then restores the original property in `finally`. It forwards other event properties and leaves unrelated events and the actual handler event argument unchanged. **It does not create a genuinely trusted event.** It does not expose extension APIs to the page, require a native helper, alter downloaded scripts, or change the browser's security preferences.

This depends on Jewel continuing to read the global `window.event`. If the site switches to checking the event argument directly, this adapter will need another approach. An unsupported property descriptor stops with an explicit message. Diagnostics identify this mode as `firefox-site-adapter`.

## Bookmarklet and shared behavior

The bookmarklet remains available for diagnostics and older page layouts. It detects the current trusted-click-only component and explains the limitation without attempting three ineffective clicks. For automatic clipping on the current page, use the extension above.

To install the diagnostic bookmarklet, open **install.html**, expand the bookmarklet section, and drag **Clip Jewel Coupons** to the bookmarks bar. Alternatively, create a bookmark and paste the entire contents of **bookmarklet.txt** into its URL field, retaining the `javascript:` prefix. Click it on the Jewel coupons page to inspect its output.

Use **Stop**, or click the bookmark/extension again, to stop. Run it again to continue. It skips hidden, disabled, and already-clipped buttons and does not click shopping, rewards redemption, or “Activate” controls. An open dialog pauses the run so you can handle sign-in, errors, or offer-specific prompts yourself.

The counter reports clicks, not server-confirmed saves. The script tracks each coupon by its ID, even when Jewel reuses the same button element for a different coupon after sorting. “Unconfirmed” means the original coupon still has a clip button after 12 seconds. Disabling a button temporarily is not confirmation. Three consecutive unconfirmed clicks stop the run. Coupons hidden by filters or in other sections are outside the current view; the script does not change filters. If visible coupons are not detected, click **Show diagnostics** in the progress box and copy the text for troubleshooting. This reports button labels, matching details, and each click's original coupon ID, resulting button ID, and wait duration locally; it does not send anything.

After an update, reopen or reload **install.html** and replace your saved bookmark by dragging the button again (or replace its URL with the new **bookmarklet.txt**). Existing bookmarks keep the old code until you replace them.

The script runs entirely inside the current page without external dependencies or private API calls. Browser policy can block bookmarklets. The source matches controls found in Jewel-Osco’s public application code on October 10, 2026, including `couponAddBtn…` buttons and `Load More coupons and deals`. Live saving still needs verification in a signed-in account, and future site changes may require selector updates.

## Development

Edit `clip-coupons.js`, then run `node build.mjs` to regenerate the bookmark URL, installer, and both extensions' copies of the clipping loop. No npm dependencies are required.

Run `node test.mjs` for browser fixture checks (requires Chromium; set `CHROMIUM` to its executable path if needed).

Run `node test-extension.mjs` to load the extension in a temporary Chromium profile with a simulated Jewel page served through request interception. It verifies that the site's trusted-event check rejects scripted clicks but accepts the extension's browser input, including pagination and stopping. This test adds host permission only to its temporary extension copy to invoke it without clicking browser chrome; the shipped extension requests access through `activeTab`.

Run `node test-firefox.mjs` to load the Firefox extension in a temporary profile against a local fixture with Jewel's exact event guard. Requires Firefox with WebDriver BiDi extension installation support (tested on Firefox 156.0.1; set `FIREFOX` to its executable if needed). It verifies clipping, pagination, stopping, property restoration, unchanged event arguments/unrelated events, and failure on an unsupported descriptor. The test adds localhost host permission and an automatic start hook only to its temporary extension copy. It does not visit Jewel or use your browser profile.
