import * as Crypto from "expo-crypto";
import * as OPSQLite from "@op-engineering/op-sqlite";
import { opSqlite } from "@priemskiyyy/shift-op-sqlite";
import { checkEngine } from "src/cases/checkEngine";

export const checkOpEngine = () => {
  const name = `engine-${Crypto.randomUUID()}.db`;

  return checkEngine({
    queue: () => opSqlite({ sdk: OPSQLite, database: { name } }),
    journal: "wal",
    synchronous: 2,
    readJournal: async () => {
      const connection = OPSQLite.open({ name });
      const { rows } = await connection.execute("PRAGMA journal_mode");

      await connection.closeAsync();

      const [row] = rows;

      return `${row?.["journal_mode"]}`;
    },
  });
};
