import { ShiftError } from "src/utils/ShiftError";

/** The code a command rejected with, so a test cannot pass on an unrelated failure. */
export const rejection = async <TValue>(operation: () => Promise<TValue>) => {
  try {
    await operation();
  } catch (error) {
    if (error instanceof ShiftError) {
      return error.code;
    }

    return "not-a-shift-error";
  }

  return null;
};
