import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { licenses } from "./plugins/licenses.ts";
import { serviceWorker } from "./plugins/serviceWorker.ts";
import { gitVersion } from "./plugins/version.ts";

export default defineConfig({
  plugins: [react(), tailwindcss(), licenses(), serviceWorker()],

  // Relative URLs: the build works under any path.
  base: "./",

  define: { APP_VERSION: JSON.stringify(gitVersion()) },

  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },

  build: {
    rolldownOptions: {
      output: {
        // Vendor chunks stay cached across app updates.
        codeSplitting: {
          groups: [
            { name: "react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: "vendor", test: /node_modules[\\/]/ },
          ],
        },
      },
    },
  },

  server: {
    port: 3000,
    strictPort: true,
    host: true,
  },

  preview: {
    port: 3001,
    strictPort: true,
    host: true,
  },

  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "plugins/**/*.test.ts", "deploy/**/*.test.ts"],
    passWithNoTests: true,
  },
});
