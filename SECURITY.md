# Security

Please report vulnerabilities privately through GitHub's security advisory flow
for this repository. Include the affected version and a minimal reproduction,
without credentials, personal job payloads, or production database files.

Job arguments, checkpoints and results are application data stored in plaintext
by the SQLite adapters. Put references in the queue and resolve secrets
inside the task. Shift's owner generation and lease fence protect queue state;
they do not replace backend authorization or make remote effects exactly once.
