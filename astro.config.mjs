import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://diystudio.ai",
  trailingSlash: "always",
  integrations: [sitemap()],
});
