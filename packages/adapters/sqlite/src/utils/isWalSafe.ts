/** SQLite's WAL reset fix includes two specific backport branches. */
export const isWalSafe = (version: string): boolean => {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);

  if (match === null) {
    return false;
  }

  const [, majorText = "", minorText = "", patchText = ""] = match;
  const major = Number.parseInt(majorText, 10);
  const minor = Number.parseInt(minorText, 10);
  const patch = Number.parseInt(patchText, 10);

  if (major !== 3) {
    return false;
  }

  if (minor === 44) {
    return patch >= 6;
  }

  if (minor === 50) {
    return patch >= 7;
  }

  if (minor === 51) {
    return patch >= 3;
  }

  return minor > 51;
};
