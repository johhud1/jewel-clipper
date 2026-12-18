import { copyFileSync } from "node:fs";

const source = new URL("./clip-coupons.js", import.meta.url);
for (const folder of ["extension", "extension-firefox"]) {
  copyFileSync(source, new URL(`./${folder}/clip-coupons.js`, import.meta.url));
}
console.log("Updated both extensions' clipping scripts.");
