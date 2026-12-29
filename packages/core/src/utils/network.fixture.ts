import { Reach } from "@priemskiyyy/reach";
import { createMockNetwork, observed } from "@priemskiyyy/reach/mock";
import type {
  MockNetworkOptions,
  ObservationInput,
} from "@priemskiyyy/reach/mock";

export const ONLINE = {
  connection: { status: observed("connected") },
  internet: { status: observed("online") },
} satisfies ObservationInput;

export const OFFLINE = {
  connection: { status: observed("disconnected") },
  internet: { status: observed("offline") },
} satisfies ObservationInput;

/** A real Reach over a source that the test speaks for. */
export const createNetwork = (options?: MockNetworkOptions) => {
  const source = createMockNetwork(options);

  return { source, network: new Reach({ adapter: source.adapter }) };
};
