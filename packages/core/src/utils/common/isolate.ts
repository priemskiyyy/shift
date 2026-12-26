/** Runs a listener so that a failure in it reaches neither the caller nor the listeners after it. */
export const isolate = (listener: () => void) => {
  try {
    listener();
  } catch {
    // A listener belongs to the host application; its failure is not Shift's to report.
  }
};
