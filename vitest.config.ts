import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // GitHub's Windows machine is sometimes several times slower, and the longest tests read more than a hundred results.
    testTimeout: 20_000,
    // Tests of colours read the style files as text.
    css: { include: [/\?raw/] },
  },
});
