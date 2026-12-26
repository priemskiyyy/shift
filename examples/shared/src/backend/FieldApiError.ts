/** A failed request; status 0 means no answer reached the client. */
export class FieldApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "FieldApiError";
    this.status = status;
  }
}
