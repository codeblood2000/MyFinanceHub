-- Phase 0: bootstrap table used to verify the database is readable and writable.
CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
