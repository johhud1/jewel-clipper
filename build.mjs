import { copyFileSync, cpSync } from "node:fs";

for (const folder of ["extension", "extension-firefox"]) {
  cpSync(new URL("./clippers/", import.meta.url), new URL(`./${folder}/clippers/`, import.meta.url), { recursive: true });
  for (const file of ["sites.js", "clip-coupons.js"]) {
    copyFileSync(new URL(file, import.meta.url), new URL(`./${folder}/${file}`, import.meta.url));
  }
}
console.log("Updated both extensions' shared scripts.");
