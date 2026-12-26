// Names a documentation example may use without declaring them. They stand for
// the reader's own application: its Shift and its API client.
declare global {
  /** The application's own API client. */
  const api: {
    fetchPage: (
      collection: string,
      page: number,
      options: { signal: AbortSignal },
    ) => Promise<{
      status: "ok" | "rate-limited";
      retryAfter: number;
      last: boolean;
    }>;
  };
}

export {};
