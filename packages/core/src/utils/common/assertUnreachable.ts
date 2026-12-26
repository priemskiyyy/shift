export const assertUnreachable = (value: never): never => {
  throw new Error(`Unexpected variant: ${JSON.stringify(value)}`);
};
