import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { execSync } from "node:child_process";

// short commit hash shown in the footer, so testers can tell which version is live
function buildSha(): string {
  const env = process.env.GITHUB_SHA;
  if (env) return env.slice(0, 7);
  try { return execSync("git rev-parse --short=7 HEAD", { encoding: "utf8" }).trim(); } catch { return "local"; }
}

// GitHub Pages serves the site at https://cardavid11.github.io/talonflame-trainer/
export default defineConfig({
  base: "/talonflame-trainer/",
  plugins: [react()],
  define: { __BUILD_SHA__: JSON.stringify(buildSha()) },
  resolve: {
    alias: {
      "grok/canvas": fileURLToPath(new URL("./src/grok/canvas.tsx", import.meta.url)),
    },
  },
});
