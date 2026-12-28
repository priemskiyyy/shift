import { journal } from "src/journal/journal";
import { launch } from "src/journal/launch";

/** Appends one event before it returns, so a process that is killed right after still leaves it. */
export const record = (name: string, data: object) => {
  const at = new Date().toISOString();

  journal.write(`${JSON.stringify({ at, launch, name, data })}\n`, {
    append: true,
  });
};
