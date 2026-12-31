import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";

// The Cloudflare plugin reads wrangler.jsonc, runs the Worker in `worker/index.ts`
// inside the dev server, and wires up local D1 / R2 emulation. `npm run dev`
// serves the React app and the API from one origin (no proxy needed).
export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare()],
  build: {
    rollupOptions: {
      output: {
        // A function, not a name list: with a list, react-dom ended up inside the charts
        // chunk, so every page had to load recharts. Recharts is left to Rollup, which
        // splits it out for the lazy screens that use it.
        manualChunks(id) {
          if (
            id.includes("commonjsHelpers") ||
            /node_modules\/(react|react-dom|scheduler|react-router|cookie|set-cookie-parser)\//.test(id)
          )
            return "react";
          if (id.includes("node_modules/@tanstack/")) return "query";
        },
      },
    },
  },
});
