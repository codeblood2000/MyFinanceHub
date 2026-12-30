-- Phase 1: core schema for accounts, categories, tags and transactions.
-- Money is stored as INTEGER minor units (e.g. paise/cents). Dates are ISO 'YYYY-MM-DD'.

CREATE TABLE accounts (
    id              INTEGER PRIMARY KEY,
    name            TEXT    NOT NULL COLLATE NOCASE UNIQUE,
    type            TEXT    NOT NULL CHECK (type IN ('bank', 'cash', 'credit_card', 'wallet', 'investment', 'loan')),
    currency        TEXT    NOT NULL DEFAULT 'INR',
    opening_balance INTEGER NOT NULL DEFAULT 0,
    is_archived     INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE categories (
    id          INTEGER PRIMARY KEY,
    name        TEXT    NOT NULL,
    kind        TEXT    NOT NULL CHECK (kind IN ('income', 'expense')),
    parent_id   INTEGER REFERENCES categories (id) ON DELETE RESTRICT,
    icon        TEXT,
    color       TEXT,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CHECK (parent_id IS NULL OR parent_id <> id)
);

-- Sibling names must be unique per kind (top-level categories have parent_id NULL).
CREATE UNIQUE INDEX ux_categories_sibling_name ON categories (kind, IFNULL(parent_id, 0), name COLLATE NOCASE);
CREATE INDEX ix_categories_parent ON categories (parent_id);

CREATE TABLE tags (
    id         INTEGER PRIMARY KEY,
    name       TEXT NOT NULL COLLATE NOCASE UNIQUE,
    color      TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE transactions (
    id            INTEGER PRIMARY KEY,
    date          TEXT    NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    type          TEXT    NOT NULL CHECK (type IN ('expense', 'income', 'transfer')),
    amount        INTEGER NOT NULL CHECK (amount > 0),
    account_id    INTEGER NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
    to_account_id INTEGER REFERENCES accounts (id) ON DELETE RESTRICT,
    category_id   INTEGER REFERENCES categories (id) ON DELETE RESTRICT,
    payee         TEXT,
    note          TEXT,
    created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CHECK (
        (type = 'transfer' AND to_account_id IS NOT NULL AND to_account_id <> account_id AND category_id IS NULL)
        OR (type <> 'transfer' AND to_account_id IS NULL)
    )
);

CREATE INDEX ix_transactions_date ON transactions (date);
CREATE INDEX ix_transactions_account ON transactions (account_id);
CREATE INDEX ix_transactions_to_account ON transactions (to_account_id);
CREATE INDEX ix_transactions_category ON transactions (category_id);

CREATE TABLE transaction_tags (
    transaction_id INTEGER NOT NULL REFERENCES transactions (id) ON DELETE CASCADE,
    tag_id         INTEGER NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
    PRIMARY KEY (transaction_id, tag_id)
) WITHOUT ROWID;

CREATE INDEX ix_transaction_tags_tag ON transaction_tags (tag_id);
