import { File, Paths } from "expo-file-system";

/** A plain file, so the journal does not depend on the SQLite under test. */
export const journal = new File(Paths.document, "evidence.jsonl");

if (!journal.exists) {
  journal.create();
}
