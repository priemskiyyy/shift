import type { JobProgress } from "@priemskiyyy/shift";
import { P, match } from "ts-pattern";

/** Turns reported progress into a 0 to 1 fraction, or null when none was reported. */
export const getProgressFraction = (progress: JobProgress | null) =>
  match(progress)
    .with({ fraction: P.number }, ({ fraction }) => fraction)
    .with({ completed: P.number, total: P.number }, ({ completed, total }) => {
      if (total === 0) {
        return 1;
      }

      return completed / total;
    })
    .otherwise(() => null);
