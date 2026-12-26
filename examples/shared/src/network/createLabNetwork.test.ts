import { expect, test } from "vitest";
import type { NetworkProvider } from "@priemskiyyy/shift";
import { createFieldApi } from "../backend/createFieldApi";
import { createLabNetwork } from "./createLabNetwork";

const createBase = () => {
  const listeners = new Set<() => void>();

  const base: NetworkProvider = {
    read: async () => ({ online: true, unmetered: true }),
    subscribe: (listener) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
  };

  return { base, listeners };
};

test("the lab takes the device offline and brings it back", async () => {
  const { base } = createBase();
  const api = createFieldApi({ latency: 0 });
  const network = createLabNetwork(base, api.lab);

  expect(await network.read()).toEqual({ online: true, unmetered: true });
  api.lab.set({ ...api.lab.get(), offline: true });
  expect(await network.read()).toEqual({ online: false, unmetered: false });
  api.lab.set({ ...api.lab.get(), offline: false });
  expect(await network.read()).toEqual({ online: true, unmetered: true });
});

test("a lab switch and the platform both wake Shift, and unsubscribing detaches both", () => {
  const { base, listeners } = createBase();
  const api = createFieldApi({ latency: 0 });
  const network = createLabNetwork(base, api.lab);
  let woken = 0;

  const unsubscribe = network.subscribe(() => {
    woken += 1;
  });

  api.lab.set({ ...api.lab.get(), offline: true });
  listeners.forEach((listener) => listener());
  expect(woken).toBe(2);
  unsubscribe();
  api.lab.set({ ...api.lab.get(), offline: false });
  expect(listeners.size).toBe(0);
  expect(woken).toBe(2);
});
