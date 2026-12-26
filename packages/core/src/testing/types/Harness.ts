import type { QueueSession } from "src/utils/QueueSession";

export type Harness = {
  first: QueueSession;
  second: QueueSession;
  dispose: () => Promise<void>;
};
