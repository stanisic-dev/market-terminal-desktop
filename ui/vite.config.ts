import { resolve } from "node:path";
import { defineConfig } from "vite";

// Two pages: the main shell and the always-on-top mini ticker window.
export default defineConfig({
  root: __dirname,
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        ticker: resolve(__dirname, "ticker.html"),
      },
    },
  },
});
