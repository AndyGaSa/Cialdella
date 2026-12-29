import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { readFileSync, existsSync, copyFileSync } from "node:fs";
export default defineConfig({
  base: "./",
  plugins: [
    vue({ template: { transformAssetUrls: false } }),
    {
      name: "verify-pages",
      apply: "build",
      writeBundle() {
        copyFileSync("CNAME", "_site/CNAME");
        if (readFileSync("_site/CNAME", "utf8").trim() !== "fcialdella.blog")
          throw new Error("Missing Pages domain");
        const html = readFileSync("_site/index.html", "utf8");
        if (!html.includes("/assets/index-") || html.includes("vue.global.prod.js"))
          throw new Error("Expected compiled frontend");
        for (const match of readFileSync("App.vue", "utf8").matchAll(/src="(assets\/[^"]+)"/g)) {
          if (!existsSync("_site/" + match[1])) throw new Error("Missing image " + match[1]);
        }
      },
    },
  ],
  build: { outDir: "_site", target: "safari16" },
});
