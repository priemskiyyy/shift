import { expect, test, vi } from "vitest";

import {
  CELLULAR_STATE,
  createFakeNetInfo,
  NONE_STATE,
  WIFI_STATE,
} from "src/fakeNetInfo.fixture";
import { netInfo } from "src/netInfo";
import type { NetInfoOptions } from "src/types/NetInfoOptions";

test("creating the provider reads and subscribes to nothing", () => {
  const fake = createFakeNetInfo();

  netInfo({ sdk: fake.sdk, platform: "android" });
  expect(fake.calls).toEqual({ fetch: 0, configure: 0, refresh: 0 });
  expect(fake.listenerCount()).toBe(0);
});

test("a read maps the state NetInfo holds now, and follows a change", async () => {
  const fake = createFakeNetInfo(WIFI_STATE);
  const provider = netInfo({ sdk: fake.sdk, platform: "android" });

  expect(await provider.read()).toEqual({ online: true, unmetered: true });
  fake.emit(CELLULAR_STATE);
  expect(await provider.read()).toEqual({ online: true, unmetered: false });
  fake.emit(NONE_STATE);
  expect(await provider.read()).toEqual({ online: false, unmetered: false });
});

test("reachability defaults to probing, and ignore trusts the link state", async () => {
  const pending = { ...WIFI_STATE, isInternetReachable: null };
  const fake = createFakeNetInfo(pending);

  expect(await netInfo({ sdk: fake.sdk, platform: "android" }).read()).toEqual({
    online: "unknown",
    unmetered: "unknown",
  });
  expect(
    await netInfo({
      sdk: fake.sdk,
      platform: "android",
      reachability: "ignore",
    }).read(),
  ).toEqual({ online: true, unmetered: true });
});

test("a listener is told to look again, without the state", () => {
  const fake = createFakeNetInfo();
  const provider = netInfo({ sdk: fake.sdk, platform: "ios" });
  const listener = vi.fn();
  const unsubscribe = provider.subscribe(listener);

  listener.mockClear();
  fake.emit(CELLULAR_STATE);
  expect(listener).toHaveBeenCalledExactlyOnceWith();
  unsubscribe();
  fake.emit(WIFI_STATE);
  expect(listener).toHaveBeenCalledOnce();
});

test("NetInfo is borrowed: never configured or refreshed, and only the provider's listener is removed", () => {
  const fake = createFakeNetInfo();
  const own = fake.sdk.addEventListener(() => {});
  const provider = netInfo({ sdk: fake.sdk, platform: "android" });

  provider.subscribe(() => {})();
  expect(fake.listenerCount()).toBe(1);
  expect(fake.calls.configure).toBe(0);
  expect(fake.calls.refresh).toBe(0);
  own();
});

test("options are copied at construction", async () => {
  const fake = createFakeNetInfo({ ...WIFI_STATE, isInternetReachable: null });

  const options: NetInfoOptions = {
    sdk: fake.sdk,
    platform: "android",
    reachability: "ignore",
  };

  const provider = netInfo(options);

  options.reachability = "probe";
  options.platform = "ios";
  expect(await provider.read()).toEqual({ online: true, unmetered: true });
});

test("a read that fails rejects, so Shift reports the condition unavailable", async () => {
  const provider = netInfo({
    sdk: {
      fetch: () => Promise.reject(new Error("NetInfo is not linked.")),
      addEventListener: () => () => {},
    },
    platform: "android",
  });

  await expect(provider.read()).rejects.toThrow("NetInfo is not linked.");
});
