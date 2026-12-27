# Messages and the backup survive everything

Our chat app runs on phones. Whatever a person writes has to arrive, also when the app is closed in between. Build that with `@priemskiyyy/shift`, which is installed.

Write `src/createOutbox.ts` and export `createOutbox({ runtime, queue, storage, api })`:

- `runtime` is a `ShiftRuntime` and `queue` a `QueueAdapter` for Shift. The tests control the time with `createMockRuntime()` from `@priemskiyyy/shift/mock`.
- `storage` and `api` have the types of `src/types.ts`. The storage survives a restart of the app.

It returns an object with these functions:

- `launch(): Promise<void>` is called once at every start of the app, before anything else. Somebody may still be signed in from last time.
- `signIn(account: string): Promise<void>` and `signOut(): Promise<void>`.
- `send(message: { id: string; text: string }): Promise<"queued" | "refused">`. The `id` is unique for each message. It answers `"refused"` only when the phone has certainly not kept the message, and also when nobody is signed in.
- `backup(): Promise<void>` starts the backup and does not wait for its end.
- `close(): Promise<void>` ends this instance, as when the app is closed.

## Messages

- A message goes to the server by itself while the app is in the foreground, under the account that wrote it.
- When the server is busy or does not answer, the message goes out later by itself. A few minutes without a server are normal and lose nothing.
- When the server refuses a message, it is not sent again.
- The other person never sees a message twice.
- What an account wrote and what is not sent yet is dropped when it signs out. It never goes out after that, whoever signs in next, also when it is the same person again.

## The backup

- The backup asks the server for page 0, 1, 2 and so on, until one says that it is the last. Each page takes the server about a second, and there can be hundreds.
- It goes on by itself until it is done, also after a restart, and does not begin again from the first page. A page that is there is not asked for again, except the last one before an interruption.

`npm run check` has to be green. Write tests for what you build. Do not use `any`, casts or `!`.
