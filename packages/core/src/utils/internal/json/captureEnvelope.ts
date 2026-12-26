import type { RawEnvelope } from "src/types/RawEnvelope";
import { captureJson } from "src/utils/internal/json/captureJson";

export const captureEnvelope = <TValue>(value: TValue): RawEnvelope => {
  if (value === undefined) {
    return { kind: "absent" };
  }

  return { kind: "json", value: captureJson(value) };
};
