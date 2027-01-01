import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss()],
  // Clear of the ports the Shell and the Apps use (5173 to 5186).
  server: { port: 5190, strictPort: true },
  build: {
    outDir: "build",
    rolldownOptions: { input: ["index.html", "stage.html"] },
  },
});
