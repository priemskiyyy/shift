import type { Harness } from "src/testing/types/Harness";

export type Register = (
  name: string,
  run: (harness: Harness) => Promise<void>,
) => void;
