import type { JobProgress } from "@priemskiyyy/shift";
import { P, match } from "ts-pattern";

/** Reads progress the way a person would say it, or answers null when nothing was reported. */
export const formatProgress = (progress: JobProgress | null) =>
  match(progress)
    .with(null, () => null)
    .with(
      { completed: P.number, total: P.number },
      ({ completed, total, unit }) =>
        `${completed} of ${total} ${unit ?? "steps"}`,
    )
    .with(
      { fraction: P.number },
      ({ fraction }) => `${Math.round(fraction * 100)}%`,
    )
    .otherwise(({ message }) => message ?? null);
