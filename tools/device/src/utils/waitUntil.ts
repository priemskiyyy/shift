import { pause } from "src/utils/pause";

/** Resolves true once the condition holds, or false after the limit. */
export const waitUntil = async (condition: () => boolean, limit: number) => {
  const started = performance.now();

  while (!condition()) {
    if (performance.now() - started > limit) {
      return false;
    }

    await pause(50);
  }

  return true;
};
