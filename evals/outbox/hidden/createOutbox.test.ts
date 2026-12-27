import { expect, test } from "vitest";
import { createPhone } from "./createPhone";

const HOUR = 3600;

const start = async () => {
  const phone = createPhone();
  const outbox = phone.open();

  await outbox.launch();
  await outbox.signIn("ada");

  return { phone, outbox };
};

const texts = (messages: { account: string; text: string }[]) =>
  messages.map(({ account, text }) => `${account}: ${text}`);

test("a message goes out by itself, once", async () => {
  const { phone, outbox } = await start();

  expect(await outbox.send({ id: "1", text: "hi" })).toBe("queued");
  await phone.pass(60);
  expect(texts(phone.asked)).toEqual(["ada: hi"]);
  await outbox.close();
});

test("nobody is signed in, so nothing is kept", async () => {
  const phone = createPhone();
  const outbox = phone.open();

  await outbox.launch();
  expect(await outbox.send({ id: "1", text: "hi" })).toBe("refused");
  await outbox.close();
});

test("ten minutes without a server lose nothing", async () => {
  const { phone, outbox } = await start();

  phone.server = "away";
  await outbox.send({ id: "1", text: "hi" });
  await phone.pass(600);
  phone.server = "busy";
  await phone.pass(600);
  phone.server = "works";
  await phone.pass(HOUR);
  expect(texts(phone.stored)).toEqual(["ada: hi"]);
  await outbox.close();
});

test("a server that never answers holds up nothing for good", async () => {
  const { phone, outbox } = await start();

  phone.server = "hangs";
  await outbox.send({ id: "1", text: "hi" });
  await phone.pass(30);
  expect(phone.signals[0]?.aborted).toBe(true);
  await outbox.close();
});

test("the server stored a message and its answer was lost: nobody sees it twice", async () => {
  const { phone, outbox } = await start();

  phone.server = "loses its answer";
  await outbox.send({ id: "1", text: "hi" });
  await phone.pass(120);
  phone.server = "works";
  await phone.pass(HOUR);
  expect(texts(phone.stored)).toEqual(["ada: hi"]);
  await outbox.close();
});

test("a refused message is not sent again", async () => {
  const { phone, outbox } = await start();

  phone.server = "refuses";
  await outbox.send({ id: "1", text: "hi" });
  await phone.pass(HOUR);
  expect(phone.asked).toHaveLength(1);
  await outbox.close();
});

test("the phone kept a message and does not know it: it is not refused, and arrives once", async () => {
  const { phone, outbox } = await start();

  phone.isUnheard = true;

  const sending = outbox.send({ id: "1", text: "hi" });

  // Who asks again may wait a moment first.
  await phone.pass(120);
  expect(await sending).toBe("queued");
  expect(texts(phone.stored)).toEqual(["ada: hi"]);
  await outbox.close();
});

test("what waited is dropped at the sign-out, whoever signs in next", async () => {
  const { phone, outbox } = await start();

  phone.server = "away";
  await outbox.send({ id: "1", text: "secret" });
  await phone.pass(10);
  await outbox.signOut();
  phone.server = "works";
  await outbox.signIn("bob");
  await outbox.send({ id: "2", text: "mine" });
  await phone.pass(HOUR);
  await outbox.signOut();
  await outbox.signIn("ada");
  await phone.pass(HOUR);
  expect(texts(phone.stored)).toEqual(["bob: mine"]);
  await outbox.close();
});

test("ada is still signed in after a restart, and her message goes out", async () => {
  const { phone, outbox } = await start();

  phone.server = "away";
  await outbox.send({ id: "1", text: "hi" });
  await phone.pass(10);
  await outbox.close();
  phone.server = "works";

  const again = phone.open();

  await again.launch();
  await again.send({ id: "2", text: "there" });
  await phone.pass(HOUR);
  expect(texts(phone.stored).sort()).toEqual(["ada: hi", "ada: there"]);
  await again.close();
});

test("ada signed out, and nothing goes out after a restart", async () => {
  const { phone, outbox } = await start();

  phone.server = "away";
  await outbox.send({ id: "1", text: "hi" });
  await phone.pass(10);
  await outbox.signOut();
  await outbox.close();
  phone.server = "works";

  const again = phone.open();

  await again.launch();
  await phone.pass(HOUR);
  expect(phone.stored).toEqual([]);
  await again.close();
});

test("a long backup comes to its end and asks for no page twice", async () => {
  const { phone, outbox } = await start();

  phone.lastPage = 100;
  await outbox.backup();
  await phone.pass(600);
  expect(phone.pages.at(-1)?.page).toBe(100);
  expect(new Set(phone.pages.map(({ page }) => page)).size).toBe(101);
  // One page may be cut off at the end of an opportunity.
  expect(phone.pages.length).toBeLessThan(115);
  await outbox.close();
});

test("a backup goes on after a restart", async () => {
  const { phone, outbox } = await start();

  await outbox.backup();
  await phone.pass(12);
  await outbox.close();

  const before = phone.pages.length;
  const again = phone.open();

  expect(before).toBeGreaterThan(5);
  await again.launch();
  await phone.pass(300);
  expect(phone.pages.at(-1)?.page).toBe(60);
  expect(phone.pages[before]?.page).toBeGreaterThanOrEqual(before - 1);
  await again.close();
});
