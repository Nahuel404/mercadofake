import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  site: "https://nahuel404.github.io",
  base: "/mercadofake",
  trailingSlash: "ignore",
  output: "static",
  integrations: [react()],
  vite: { plugins: [tailwindcss()] },
});
