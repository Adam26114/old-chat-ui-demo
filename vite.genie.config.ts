import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: { outDir: "../dist/genie", emptyOutDir: true },
});
