import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

// Le site construit va dans docs/ : c'est le dossier que GitHub Pages publie.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwind()],
  build: { outDir: "docs", emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
