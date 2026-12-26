import { ShiftError } from "@priemskiyyy/shift";
import { useContext } from "react";

import type { RegisteredShift } from "src/types/Register";
import { ShiftContext } from "src/context/ShiftContext";

/**
 * Returns the nearest provider's Shift, starting nothing, and throws when
 * there is no provider. Augment `Register` to type it.
 *
 * @example
 * ```tsx
 * const jobs = useShift();
 *
 * const handleSendPress = () => {
 *   jobs.task("send").enqueue({ chat, text });
 * };
 * ```
 */
export const useShift = (): RegisteredShift => {
  const shift = useContext(ShiftContext);

  if (shift === undefined) {
    throw new ShiftError({
      code: "INVALID_CONFIGURATION",
      message: "Shift hooks must be used within a ShiftProvider.",
    });
  }

  return shift;
};
