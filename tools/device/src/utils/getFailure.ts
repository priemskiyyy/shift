import { ShiftError } from "@priemskiyyy/shift";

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
