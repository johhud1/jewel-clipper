// Shared by both background scripts and the isolated script in the active tab.
function couponSite(url) {
  if (/^https:\/\/(www\.)?jewelosco\.com\/loyalty\/coupons-deals(?:\.html)?\/?(?:[?#]|$)/i.test(url)) return "jewel";
  if (/^https:\/\/(www\.)?marianos\.com\/savings\/cl\/coupons\/?(?:[?#]|$)/i.test(url)) return "marianos";
  return null;
}

// The site ID comes from the allowlist above, never from the page.
function couponScripts(site) {
  return ["sites.js", "driver.js", `clippers/${site}.js`, "clip-coupons.js"];
}
