/** A tiny observable value; the example's lab state and network log live in stores. */
export type Store<TValue> = {
  get: () => TValue;
  set: (value: TValue) => void;
  subscribe: (listener: () => void) => () => void;
};
