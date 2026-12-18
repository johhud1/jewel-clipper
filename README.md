# Jewel-Osco Coupon Clipper

This browser extension automatically clips available digital coupons for your Jewel-Osco account. Sign in on the [Jewel-Osco coupons page](https://www.jewelosco.com/loyalty/coupons-deals), click the extension icon, and keep the tab active while it runs.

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

## Roadmap

### Support more grocery stores and coupon sites

Jewel-Osco is currently the only supported site.

- [ ] Separate Jewel-Osco’s page URLs and coupon controls from the shared clipping logic.
- [ ] Add support for other grocery stores and standalone coupon sites, one site at a time.
- [ ] Test each new site in Chrome, Edge, and Firefox to verify that the extensions clip available offers, skip saved coupons, and load more deals.
