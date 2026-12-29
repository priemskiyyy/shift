import { expect, test } from "vitest";
import { Reach } from "@priemskiyyy/reach";
import { createMockNetwork, observed } from "@priemskiyyy/reach/mock";
import { createFieldApi } from "../backend/createFieldApi";
import { createLabNetwork } from "./createLabNetwork";

const createFixture = () => {
  const source = createMockNetwork({
    initial: { connection: { status: observed("connected") } },
  });

  const base = new Reach({ adapter: source.adapter });
  const api = createFieldApi({ latency: 0 });

  return { source, base, api, network: createLabNetwork(base, api.lab) };
};

test("the lab takes the device offline and brings it back", () => {
  const { base, api, network } = createFixture();

  network.start();
  expect(network.state.get()).toBe(base.state.get());
  expect(network.state.get().connection.status).toBe("connected");
  api.lab.set({ ...api.lab.get(), offline: true });
  expect(network.state.get().connection.status).toBe("disconnected");
  api.lab.set({ ...api.lab.get(), offline: false });
  expect(network.state.get().connection.status).toBe("connected");
});

test("a lab switch and the platform both wake Shift, and unsubscribing detaches both", () => {
  const { source, api, network } = createFixture();
  let woken = 0;

  network.start();

  const unsubscribe = network.state.subscribe(() => {
    woken += 1;
  });

  api.lab.set({ ...api.lab.get(), offline: true });
  source.emit();
  expect(woken).toBe(2);
  unsubscribe();
  api.lab.set({ ...api.lab.get(), offline: false });
  source.emit({ connection: { status: observed("connected") } });
  expect(woken).toBe(2);
});
