import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { readFileSync, readdirSync, copyFileSync, renameSync } from "node:fs";

export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [
    vue({ template: { transformAssetUrls: false } }),
    {
      name: "pages",
      apply: "build",
      writeBundle() {
        renameSync("_site/source.html", "_site/index.html");
        copyFileSync("assets/tucu-2026.mp3", "_site/assets/tucu-2026.mp3");
        copyFileSync("assets/contigo.b64", "_site/assets/contigo.b64");
        copyFileSync("assets/geist-LICENSE.txt", "_site/assets/geist-LICENSE.txt");
        copyFileSync("CNAME", "_site/CNAME");
        for (const file of readdirSync("assets").filter((file) => /\.(png|jpe?g)$/.test(file)))
          copyFileSync("assets/" + file, "_site/assets/" + file);
        const html = readFileSync("_site/index.html", "utf8");
        if (!html.includes("/assets/source-") || html.includes("vue.global.prod.js"))
          throw new Error("Missing compiled frontend");
      },
    },
  ],
  build: {
    outDir: "_site",
    target: "safari16",
    rolldownOptions: {
      input: "source.html",
      output: {
        assetFileNames: (asset) =>
          /\.(png|jpe?g|woff2)$/.test(asset.names[0])
            ? "assets/[name][extname]"
            : "assets/[name]-[hash][extname]",
      },
    },
  },
});
