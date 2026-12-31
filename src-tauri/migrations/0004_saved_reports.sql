-- Phase 4: saved report definitions (see src/reports/definition.ts for the JSON shape).
-- dashboard_position orders the reports pinned to the dashboard; NULL means not pinned.

CREATE TABLE saved_reports (
    id                 INTEGER PRIMARY KEY,
    name               TEXT    NOT NULL COLLATE NOCASE UNIQUE,
    definition_json    TEXT    NOT NULL CHECK (json_valid(definition_json)),
    dashboard_position INTEGER,
    created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO saved_reports (name, definition_json, dashboard_position) VALUES
    ('Income vs expense',
     '{"version":1,"timeframe":{"preset":"last_12_months"},"types":["income","expense"],"groupBy":["month","type"],"chart":"bar"}',
     1),
    ('Top spending categories',
     '{"version":1,"timeframe":{"preset":"this_month"},"types":["expense"],"groupBy":["category"],"chart":"donut","topN":6,"compareTo":"previous_period"}',
     2),
    ('Monthly spending trend',
     '{"version":1,"timeframe":{"preset":"last_12_months"},"types":["expense"],"groupBy":["month"],"chart":"line"}',
     3),
    ('Spending by category per month',
     '{"version":1,"timeframe":{"preset":"last_12_months"},"types":["expense"],"groupBy":["month","category"],"chart":"stacked_bar"}',
     NULL),
    ('Spending by tag',
     '{"version":1,"timeframe":{"preset":"this_year"},"types":["expense"],"groupBy":["tag"],"chart":"bar"}',
     NULL);
