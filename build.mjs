import { readFileSync, writeFileSync } from "node:fs";

const source = readFileSync(new URL("./clip-coupons.js", import.meta.url), "utf8");
writeFileSync(new URL("./extension/clip-coupons.js", import.meta.url), source);
writeFileSync(new URL("./extension-firefox/clip-coupons.js", import.meta.url), source);
const bookmarklet = "javascript:" + encodeURIComponent(source);
writeFileSync(new URL("./bookmarklet.txt", import.meta.url), bookmarklet + "\n");
// Percent-encode apostrophes too so the URL is safe in a quoted HTML attribute.
const href = bookmarklet.replace(/'/g, "%27");
writeFileSync(new URL("./install.html", import.meta.url), `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Jewel coupon clipper</title>
<style>body{max-width:650px;margin:60px auto;padding:0 24px;font:18px/1.6 system-ui;color:#18212b}a.bookmark{display:inline-block;background:#b82025;color:white;padding:12px 20px;border-radius:8px;text-decoration:none}textarea{width:100%;height:100px}small{color:#555}</style>
<h1>Jewel coupon clipper</h1>
<p>Jewel's current coupon buttons reject ordinary JavaScript-generated clicks. Use one of the included browser extensions for automatic clipping.</p>
<h2>Chrome or Edge</h2>
<ol><li>Open <code>chrome://extensions</code> (Edge: <code>edge://extensions</code>) and enable <strong>Developer mode</strong>.</li>
<li>Choose <strong>Load unpacked</strong> and select this project's <strong>extension</strong> folder.</li>
<li>Open Jewel's coupon page, sign in, clear filters, then click the extension icon. Keep that tab active.</li></ol>
<p>The extension uses the browser's debugger permission to generate browser-level clicks. A debugging banner appears while it runs; it detaches when finished or stopped.</p>
<h2>Firefox</h2>
<ol><li>Open <code>about:debugging#/runtime/this-firefox</code>.</li>
<li>Click <strong>Load Temporary Add-on</strong> and select <strong>extension-firefox/manifest.json</strong> in this project.</li>
<li>Open Jewel's coupons page and click <strong>Jewel Coupon Clipper for Firefox</strong> in the extensions menu. Keep that tab active.</li></ol>
<p>Requires Firefox 128 or later. The temporary installation lasts until Firefox restarts. This version uses a scoped adapter for Jewel's current coupon handler; it does not generate trusted browser events. See README.md for details.</p>
<details><summary>Bookmarklet (diagnostics and older page layouts)</summary>
<p>The bookmarklet can identify coupons, but cannot click the current controls. Drag this button to your bookmarks bar to use its diagnostics:</p>
<p><a class="bookmark" href='${href}'>Clip Jewel Coupons</a></p>
<ol><li>Open <a href="https://www.jewelosco.com/loyalty/coupons-deals">Jewel-Osco coupons</a> and sign in.</li>
<li>Select all coupons, clear search and category filters, and wait for coupons to appear.</li>
<li>Click your saved bookmark to open its progress and diagnostics box.</li></ol>
<p>The progress box includes a Stop button. Clicking the bookmark again also stops it. Refresh afterward to verify saved coupons.</p>
<p>Updating? Replace your existing bookmark with this button; saved bookmarks keep the old code. If visible coupons are missed, click <strong>Show diagnostics</strong> in the progress box and copy its text for troubleshooting.</p>
<details><summary>Install manually</summary><p>Create a bookmark named “Clip Jewel Coupons” and replace its URL with the entire text below, including <code>javascript:</code>.</p><textarea readonly aria-label="Bookmarklet URL">${bookmarklet}</textarea></details>
<p><small>Runs locally in your signed-in tab. No external scripts, credentials, or private APIs are used. It processes clip buttons in the current view; filters can hide coupons. Click counts are attempts, not a guarantee that Jewel saved every coupon.</small></p>
</details>
</html>\n`);
console.log("Built bookmarklet.txt, install.html, and both extension scripts");
