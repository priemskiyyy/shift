import { ShiftError } from "src/utils/ShiftError";

export const advanceCounter = (value: number, increment = 1) => {
  const next = value + increment;

  if (!Number.isSafeInteger(next) || next < 0) {
    throw new ShiftError({
      code: "PROTOCOL",
      message: "A persisted counter or timestamp exceeded its safe range.",
    });
  }

  return next;
};
