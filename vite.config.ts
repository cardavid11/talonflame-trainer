import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

// GitHub Pages serves the site at https://cardavid11.github.io/talonflame-trainer/
export default defineConfig({
  base: "/talonflame-trainer/",
  plugins: [react()],
  resolve: {
    alias: {
      "grok/canvas": fileURLToPath(new URL("./src/grok/canvas.tsx", import.meta.url)),
    },
  },
});
