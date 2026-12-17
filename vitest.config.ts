import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      environmentOptions: { jsdom: { url: "http://localhost/w/demo" } },
      env: { VITE_ENABLE_SUPABASE_DATA: "false", VITE_SUPABASE_URL: "" },
      include: ["src/**/*.test.{ts,tsx}"],
      restoreMocks: true,
    },
  })
);
