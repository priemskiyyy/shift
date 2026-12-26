import type { StoredError } from "src/types/StoredError";

export type QuarantineRequest = {
  job: { id: string; revision: number };
  at: number;
  code: StoredError["code"];
};
