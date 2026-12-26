import type * as SQLite from "expo-sqlite";
import { expectTypeOf } from "vitest";

import type { ExpoSqliteLike } from "src/types/ExpoSqliteLike";

expectTypeOf<typeof SQLite>().toExtend<ExpoSqliteLike>();
expectTypeOf<typeof SQLite.openDatabaseAsync>().not.toExtend<ExpoSqliteLike>();
