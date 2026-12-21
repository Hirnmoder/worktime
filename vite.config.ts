import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],

  // Relative base so the built files work under any path
  // (e.g. served by nginx at / or a sub-path).
  base: "./",

  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },

  build: {
    rolldownOptions: {
      output: {
        // Separate long-lived vendor chunks so app updates don't invalidate
        // the (large, rarely changing) library code in browser caches.
        codeSplitting: {
          groups: [
            { name: "react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: "charts", test: /node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor)[\\/]/ },
            { name: "vendor", test: /node_modules[\\/]/ },
          ],
        },
      },
    },
  },

  // Dev server: fixed port matching the devcontainer forward;
  // host: true binds 0.0.0.0 so it is reachable from outside the container.
  server: {
    port: 3000,
    strictPort: true,
    host: true,
  },

  // `npm run preview` serves the production build from dist/.
  preview: {
    port: 3001,
    strictPort: true,
    host: true,
  },

  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    passWithNoTests: true,
  },
});
