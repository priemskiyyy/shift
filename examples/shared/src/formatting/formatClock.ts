/** Formats a wall-clock timestamp as HH:MM:SS in the device's timezone. */
export const formatClock = (at: number) =>
  new Date(at).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
