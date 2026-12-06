import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// "@/" matches tsconfig paths so component tests can import app modules; JSX is compiled with the automatic runtime.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
});
