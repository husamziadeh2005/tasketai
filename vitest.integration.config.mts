import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import path from "node:path";

// Runs against a real Supabase project using only the publishable key, so
// every check goes through Row Level Security exactly as the app does.
export default defineConfig(({ mode }) => ({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: loadEnv(mode, process.cwd(), ""),
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
}));
