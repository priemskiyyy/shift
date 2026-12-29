import type { ReachLike } from "src/types/ReachLike";

/** The network of one opportunity. It has a lease of its own, because a wake finds the source closed. */
export class NetworkGate {
  #network: ReachLike;

  #lease: { release: () => void } | null = null;

  #opening: Promise<void> | null = null;

  constructor(network: ReachLike) {
    this.#network = network;
  }

  /** Opens the source for the first gated job, and answers with what it says now. */
  read = async () => {
    if (this.#opening === null) {
      this.#opening = this.#open();
    }

    await this.#opening;

    return this.#network.state.get();
  };

  release = () => {
    this.#lease?.release();
  };

  // Asked only when there is no answer, and once: on iOS each refresh makes NetInfo begin its reachability probe again, so one before every claim would never let a slow probe end.
  #open = async () => {
    const lease = this.#network.start();

    this.#lease = lease;
    await lease.ready;

    const { evidence } = this.#network.state.get();

    if (evidence["connection.status"].status !== "current") {
      await this.#network.refresh();
    }
  };
}
