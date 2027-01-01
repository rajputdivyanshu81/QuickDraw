-- The state now. `fails` counts the failed checks in a row, `failing_since` is the time of the first of them.
CREATE TABLE part (
  id TEXT PRIMARY KEY,
  up INTEGER NOT NULL,
  fails INTEGER NOT NULL,
  failing_since INTEGER,
  checked_at INTEGER NOT NULL
) WITHOUT ROWID;

-- One row for each part and day (UTC), and none for each check, so this stays small
CREATE TABLE day (
  part TEXT NOT NULL,
  day TEXT NOT NULL,
  checks INTEGER NOT NULL,
  down INTEGER NOT NULL,
  PRIMARY KEY (part, day)
) WITHOUT ROWID;

CREATE TABLE outage (
  part TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  PRIMARY KEY (part, started_at)
) WITHOUT ROWID;
CREATE INDEX outage_started_at ON outage (started_at);
