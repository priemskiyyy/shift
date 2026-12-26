import type { TaskDefinition } from "src/types/TaskDefinition";
import { NAME_LIMIT } from "src/utils/constants/limits";
import { nameSchema } from "src/utils/internal/schema/nameSchema";
import { parseOption } from "src/utils/internal/schema/parseOption";
import { ShiftError } from "src/utils/ShiftError";

/**
 * The registry as a frozen object without a prototype, so `registry[name]` keeps the typed
 * pairing of a key and its definition and "constructor" is just another name, plus the same
 * definitions by id for lookups from stored jobs.
 */
export const readRegistry = <TRegistry extends Record<string, TaskDefinition>>(
  tasks: TRegistry,
  hasNetwork: boolean,
) => {
  const registry: TRegistry = { ...tasks };
  const definitions = new Map<string, TRegistry[keyof TRegistry]>();

  Object.setPrototypeOf(registry, null);
  Object.freeze(registry);

  for (const name in registry) {
    const definition = registry[name];

    // A registry has no holes; this narrows the indexed access.
    if (definition === undefined) {
      continue;
    }

    if (
      definition.implementation.policy.constraints.network !== null &&
      !hasNetwork
    ) {
      throw new ShiftError({
        code: "INVALID_CONFIGURATION",
        message: `The task "${name}" needs network evidence, so pass a network option to new Shift().`,
      });
    }

    parseOption(nameSchema, name, {
      code: "INVALID_CONFIGURATION",
      message: `Task IDs must contain 1 to ${NAME_LIMIT} characters.`,
    });

    definitions.set(name, definition);
  }

  return { registry, definitions };
};
