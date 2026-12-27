import type { Reservation } from "src/types/internal/Reservation";
import type { StoredJob } from "src/types/StoredJob";

export class Reservations {
  #slots = new Map<string, Set<Reservation>>();

  isFull = (namespace: string, concurrency: number) =>
    (this.#slots.get(namespace)?.size ?? 0) >= concurrency;

  hasCapacity = (
    namespace: string,
    job: Pick<StoredJob, "id">,
    concurrency: number,
  ) => {
    const occupied = this.#slots.get(namespace);

    if (occupied === undefined) {
      return true;
    }

    if (
      this.isFull(namespace, concurrency) ||
      [...occupied].some((item) => item.job.id === job.id)
    ) {
      return false;
    }

    return true;
  };

  reserve = (namespace: string, job: StoredJob): Reservation => {
    const occupied = this.#slots.get(namespace) ?? new Set<Reservation>();

    const reservation: Reservation = {
      job,
      physical: false,
      complete: false,
      release: () => {
        if (!reservation.complete || reservation.physical) {
          return;
        }

        occupied.delete(reservation);

        if (occupied.size === 0) {
          this.#slots.delete(namespace);
        }
      },
    };

    occupied.add(reservation);
    this.#slots.set(namespace, occupied);

    return reservation;
  };
}
