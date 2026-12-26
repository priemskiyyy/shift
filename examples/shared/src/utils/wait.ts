/** Waits on a host timer and rejects as soon as the signal aborts. */
export const wait = (
  milliseconds: number,
  signal: AbortSignal,
): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("The request was aborted."));

      return;
    }

    const handleAbort = () => {
      clearTimeout(timer);
      reject(new Error("The request was aborted."));
    };

    const timer = setTimeout(() => {
      signal.removeEventListener("abort", handleAbort);
      resolve();
    }, milliseconds);

    signal.addEventListener("abort", handleAbort, { once: true });
  });
