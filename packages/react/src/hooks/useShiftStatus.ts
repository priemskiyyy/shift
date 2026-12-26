import { useStore } from "src/hooks/internal/useStore";
import { useShift } from "src/hooks/useShift";

const NOT_OPENED: { status: "uninitialized" } = Object.freeze({
  status: "uninitialized",
});

const getServerSnapshot = () => NOT_OPENED;

/**
 * Observes the storage status of the nearest Shift: uninitialized, opening,
 * ready, error (with the `ShiftError` that kept it closed) or disposed.
 * Observing never opens storage.
 *
 * @example
 * ```tsx
 * const storage = useShiftStatus();
 *
 * if (storage.status === "error") {
 *   return <Text>{storage.error.code}</Text>;
 * }
 * ```
 */
export const useShiftStatus = () =>
  useStore(useShift().status, getServerSnapshot);
