// Pages in branch mode serves index.html from main. Keep a reproducible snapshot
// alongside the source so both Pages modes deliver the same compiled files.
import { readFileSync, readdirSync, copyFileSync, unlinkSync } from "node:fs";
const write = process.argv.includes("--write");
const generated = (dir) => readdirSync(dir).filter((file) => /^source-[\w-]+\.(js|css)$/.test(file));
const files = generated("_site/assets");
if (files.length !== 2) throw new Error("Check generated assets before updating the snapshot");
for (const path of ["index.html", ...files.map((file) => "assets/" + file)]) {
  if (write) copyFileSync("_site/" + path, path);
  else if (!readFileSync(path).equals(readFileSync("_site/" + path))) throw new Error("Run bun run snapshot");
}
if (write) {
  for (const file of generated("assets")) if (!files.includes(file)) unlinkSync("assets/" + file);
}
