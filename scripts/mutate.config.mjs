import path from "node:path";
import { mergeConfig } from "vitest/config";
import base from "../vitest.config.ts";
import { mutants } from "./mutants.mjs";
import { workspace } from "./packages.mjs";

const { SHIFT_MUTANT } = process.env;
const mutant = SHIFT_MUTANT === undefined ? undefined : mutants[SHIFT_MUTANT];

// The mistake exists only in what Vitest loads. No file changes, not even when a run is stopped, and several can go on at once.
export default mergeConfig(base, {
  root: workspace,
  // The cache does not know about the mistake and would hand out the right code.
  test: { fsModuleCache: false },
  plugins: [
    {
      name: "shift-mutant",
      enforce: "pre",
      transform(code, id) {
        const [file] = id.split("?");

        if (
          mutant === undefined ||
          file !== path.join(workspace, mutant.file)
        ) {
          return null;
        }

        return {
          code: code.replace(mutant.find, () => mutant.replace),
          map: null,
        };
      },
    },
  ],
});
