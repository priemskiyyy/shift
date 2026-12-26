import type { Shift, TaskDefinition } from "@priemskiyyy/shift";

/**
 * Declaration-merging target that types every export of this package with the
 * application's Shift. Augment it once, next to the Shift:
 *
 * @example
 * ```ts
 * declare module "@priemskiyyy/shift-react" {
 *   interface Register {
 *     shift: typeof jobs;
 *   }
 * }
 * ```
 */
export interface Register {}

/** The Shift an unregistered binding accepts. The marker property exists on no Shift, so registration cannot be forgotten on any TypeScript version. */
type UnregisteredShift = {
  "~register": "Augment Register in @priemskiyyy/shift-react with your Shift.";
} & Shift<Record<string, TaskDefinition>>;

/**
 * The registered Shift. Unregistered, it is the untyped Shift, which a Shift
 * typed by its own tasks cannot be assigned to.
 *
 * @example
 * ```ts
 * const jobs: RegisteredShift = useShift();
 * ```
 */
export type RegisteredShift = Register extends { shift: infer TInstance }
  ? TInstance
  : UnregisteredShift;
