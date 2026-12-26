import type * as OPSQLite from "@op-engineering/op-sqlite";
import { expectTypeOf } from "vitest";

import type { OpSqliteLike } from "src/types/OpSqliteLike";

expectTypeOf<typeof OPSQLite>().toExtend<OpSqliteLike>();
expectTypeOf<typeof OPSQLite.open>().not.toExtend<OpSqliteLike>();
