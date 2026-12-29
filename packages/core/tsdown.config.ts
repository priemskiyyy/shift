import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts", "src/mock.ts", "src/testing.ts", "src/adapter.ts"],
  format: ["esm"],
  target: "es2022",
  platform: "neutral",
  dts: true,
  clean: true,
  sourcemap: true,
  // Only Noon is bundled. Any other package has to be a dependency.
  deps: { onlyBundle: ["@priemskiyyy/noon"] },
});
