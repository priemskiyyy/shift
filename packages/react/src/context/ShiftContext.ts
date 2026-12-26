import { createContext } from "react";

import type { RegisteredShift } from "src/types/Register";

export const ShiftContext = createContext<RegisteredShift | undefined>(
  undefined,
);
