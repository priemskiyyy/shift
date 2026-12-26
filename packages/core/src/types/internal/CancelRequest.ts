export type CancelRequest = {
  job: { id: string };
  task?: { id: string };
  reason: string;
  at: number;
};
