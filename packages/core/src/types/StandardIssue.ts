/** One problem a Standard Schema validator reports. Only `path` is ever surfaced: a message could quote the value. */
export type StandardIssue = {
  message: string;
  path?: Iterable<PropertyKey | { key: PropertyKey }> | undefined;
};
