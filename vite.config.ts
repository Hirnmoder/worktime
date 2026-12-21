import { defineConfig } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
  // Relative base so the built files work under any path
  // (e.g. served by nginx at / or a sub-path).
  base: "./",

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
    include: ["src/**/*.test.ts"],
    passWithNoTests: true,
  },
});
