export type Storage = {
  get: (name: string) => string | null;
  /** `null` takes the value away. */
  set: (name: string, value: string | null) => void;
};

export type Api = {
  /**
   * Stores a message for the other person. The server stores one message for each `key`. It rejects when the
   * server does not answer, and then nobody knows whether the message is stored.
   */
  sendMessage: (request: {
    account: string;
    key: string;
    text: string;
    signal: AbortSignal;
  }) => Promise<"stored" | "busy" | "refused">;
  /** Copies one page of the history into the backup. It rejects when the server does not answer. */
  backupPage: (request: {
    account: string;
    page: number;
    signal: AbortSignal;
  }) => Promise<{ isLast: boolean }>;
};
