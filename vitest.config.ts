import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@mercadofake/shared-types": r("./packages/shared-types/src/index.ts"),
      "@mercadofake/url-parser": r("./packages/url-parser/src/index.ts"),
      "@mercadofake/hardware-database": r("./packages/hardware-database/src/index.ts"),
      "@mercadofake/risk-engine/fixtures": r("./packages/risk-engine/src/fixtures.ts"),
      "@mercadofake/risk-engine": r("./packages/risk-engine/src/index.ts"),
      "@mercadofake/marketplace-adapters": r("./packages/marketplace-adapters/src/index.ts"),
    },
  },
  test: {
    include: ["packages/**/*.test.ts", "apps/api/**/*.test.ts", "tests/unit/**/*.test.ts"],
    environment: "node",
  },
});
