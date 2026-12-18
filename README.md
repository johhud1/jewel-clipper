# Jewel-Osco and Mariano’s Coupon Clipper

Sign in on the [Jewel-Osco coupons page](https://www.jewelosco.com/loyalty/coupons-deals) or the [Mariano’s digital coupons page](https://www.marianos.com/savings/cl/coupons/). Wait for the coupons to appear, click the extension icon, and keep the tab active.

The extension clips available coupons in the current view and loads more as it goes. On Mariano’s, it scrolls through the offers and skips coupons that are already clipped. Click **Stop** to pause, or refresh the page when it finishes to verify your saved coupons.

## Installation

Clone this repository or download and extract the ZIP file. Then follow the steps for your browser.

### Chrome or Edge

1. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
2. Enable **Developer mode** ( toggle button in the upper right ).
3. Click **Load unpacked** and select the `extension` folder.

### Firefox 128 or later (desktop)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and select `extension-firefox/manifest.json`.

Firefox removes temporary add-ons when it closes. Repeat these steps after restarting Firefox.

## Adding a store

1. Map the store’s HTTPS coupon page to a site ID in `sites.js`. Both extensions use that ID to load only `clippers/<id>.js` for the active tab.
2. Implement `createCouponClipper` in that file. See [Mariano’s](clippers/marianos.js) for scroll loading or [Jewel-Osco](clippers/jewel.js) for a **Load more** button. Each clipper identifies available coupons, provides a stable key for each offer, and handles pagination.
3. Add a test page for the store and exercise it in both browser suites. Run `node build.mjs` to copy the shared source into both extension folders, then run `node test.mjs`, `node test-extension.mjs`, and `node test-firefox.mjs`.

## Roadmap

### Support more grocery stores and coupon sites

- [x] Share coupon page URL checks across both extensions.
- [x] Add Mariano’s digital coupons. ( Note Mariano's restricts to 250 clipped coupons at a time )
- [ ] Add support for other grocery stores and standalone coupon sites, one site at a time.
- [ ] Test each new site in Chrome, Edge, and Firefox to verify that the extensions clip available offers, skip saved coupons, and load more deals.
