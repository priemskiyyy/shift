import { PermanentJobError } from "@priemskiyyy/shift";
import { FieldApiError } from "../backend/FieldApiError";

/** A rejection is final. Any other failure propagates, and the task's retry policy decides when to try again. */
export const runRequest = async (request: () => Promise<void>) => {
  try {
    await request();
  } catch (error) {
    if (error instanceof FieldApiError && error.status === 422) {
      throw new PermanentJobError(error.message);
    }

    throw error;
  }
};
