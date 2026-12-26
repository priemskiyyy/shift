/**
 * Runs async operations one at a time, in the order they were added, and
 * reports when the queue is idle.
 *
 * @example
 * ```ts
 * const queue = new SerialQueue();
 *
 * await queue.run(async () => save(first));
 * await queue.settled();
 * ```
 */
export class SerialQueue {
  #tail = Promise.resolve();

  run = <TValue>(operation: () => Promise<TValue>): Promise<TValue> => {
    const result = this.#tail.then(operation);

    this.#tail = result.then(
      () => {},
      () => {},
    );

    return result;
  };

  settled = () => this.#tail;
}
