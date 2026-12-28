import { pause } from "src/utils/pause";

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
