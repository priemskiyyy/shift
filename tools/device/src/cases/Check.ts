/** One claim of the documentation, and whether this device agreed. */
export type Check = {
  claim: string;
  pass: boolean;
  seen: string | number | boolean | null;
};
