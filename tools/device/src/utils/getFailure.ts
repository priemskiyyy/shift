import { ShiftError } from "@priemskiyyy/shift";

/** The code an operation failed with, or null when it did not fail. */
export const getFailure = async (operation: Promise<object | void>) => {
  try {
    await operation;

    return null;
  } catch (error) {
    if (error instanceof ShiftError) {
      return error.code;
    }

    return `not a ShiftError: ${error}`;
  }
};
