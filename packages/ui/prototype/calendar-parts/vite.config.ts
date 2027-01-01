import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
export default defineConfig({
  root: import.meta.dirname,
  plugins: [tailwindcss()],
  server: { port: 5198, strictPort: true, fs: { strict: false } },
});
