import * as Crypto from "expo-crypto";
import * as SQLite from "expo-sqlite";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";
import { checkEngine } from "src/cases/checkEngine";

export const checkExpoEngine = () => {
  const name = `engine-${Crypto.randomUUID()}.db`;

  return checkEngine({
    queue: () => expoSqlite({ sdk: SQLite, database: { name } }),
    journal: "delete",
    synchronous: 3,
    readJournal: async () => {
      const connection = await SQLite.openDatabaseAsync(name, {
        useNewConnection: true,
      });

      const row = await connection.getFirstAsync<{ journal_mode: string }>(
        "PRAGMA journal_mode",
      );

      await connection.closeAsync();

      return row?.journal_mode ?? "nothing";
    },
  });
};
