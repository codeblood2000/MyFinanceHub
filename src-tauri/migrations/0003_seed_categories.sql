-- Phase 1: default categories. Users can rename, re-colour, archive or delete them freely.

INSERT INTO categories (name, kind, icon, color, sort_order) VALUES
    ('Food & Dining',      'expense', 'utensils',         '#f97316', 1),
    ('Housing',            'expense', 'house',            '#8b5cf6', 2),
    ('Utilities',          'expense', 'plug',             '#eab308', 3),
    ('Transportation',     'expense', 'car',              '#3b82f6', 4),
    ('Shopping',           'expense', 'shopping-bag',     '#ec4899', 5),
    ('Health',             'expense', 'heart-pulse',      '#ef4444', 6),
    ('Insurance',          'expense', 'shield',           '#14b8a6', 7),
    ('Entertainment',      'expense', 'clapperboard',     '#a855f7', 8),
    ('Travel',             'expense', 'plane',            '#0ea5e9', 9),
    ('Education',          'expense', 'graduation-cap',   '#6366f1', 10),
    ('Personal Care',      'expense', 'sparkles',         '#f43f5e', 11),
    ('Gifts & Donations',  'expense', 'gift',             '#d946ef', 12),
    ('Taxes',              'expense', 'landmark',         '#64748b', 13),
    ('Fees & Charges',     'expense', 'receipt',          '#78716c', 14),
    ('Miscellaneous',      'expense', 'circle-ellipsis',  '#9ca3af', 15),
    ('Salary',             'income',  'briefcase',        '#22c55e', 1),
    ('Bonus',              'income',  'award',            '#16a34a', 2),
    ('Freelance',          'income',  'laptop',           '#10b981', 3),
    ('Interest',           'income',  'percent',          '#059669', 4),
    ('Dividends',          'income',  'trending-up',      '#047857', 5),
    ('Rental Income',      'income',  'building',         '#15803d', 6),
    ('Refunds',            'income',  'undo-2',           '#65a30d', 7),
    ('Gifts Received',     'income',  'gift',             '#84cc16', 8),
    ('Other Income',       'income',  'circle-plus',      '#4d7c0f', 9);

INSERT INTO categories (name, kind, parent_id, sort_order)
SELECT child.name, 'expense', parent.id, child.sort_order
FROM (
              SELECT 'Food & Dining'  AS parent, 'Groceries'           AS name, 1 AS sort_order
    UNION ALL SELECT 'Food & Dining',  'Restaurants',          2
    UNION ALL SELECT 'Food & Dining',  'Food Delivery',        3
    UNION ALL SELECT 'Housing',        'Rent',                 1
    UNION ALL SELECT 'Housing',        'Maintenance',          2
    UNION ALL SELECT 'Housing',        'Home Supplies',        3
    UNION ALL SELECT 'Utilities',      'Electricity',          1
    UNION ALL SELECT 'Utilities',      'Water',                2
    UNION ALL SELECT 'Utilities',      'Gas',                  3
    UNION ALL SELECT 'Utilities',      'Internet',             4
    UNION ALL SELECT 'Utilities',      'Mobile',               5
    UNION ALL SELECT 'Transportation', 'Fuel',                 1
    UNION ALL SELECT 'Transportation', 'Public Transport',     2
    UNION ALL SELECT 'Transportation', 'Cab',                  3
    UNION ALL SELECT 'Transportation', 'Vehicle Maintenance',  4
    UNION ALL SELECT 'Shopping',       'Clothing',             1
    UNION ALL SELECT 'Shopping',       'Electronics',          2
    UNION ALL SELECT 'Shopping',       'Household',            3
    UNION ALL SELECT 'Health',         'Medical',              1
    UNION ALL SELECT 'Health',         'Pharmacy',             2
    UNION ALL SELECT 'Health',         'Fitness',              3
    UNION ALL SELECT 'Insurance',      'Health Insurance',     1
    UNION ALL SELECT 'Insurance',      'Life Insurance',       2
    UNION ALL SELECT 'Insurance',      'Vehicle Insurance',    3
    UNION ALL SELECT 'Entertainment',  'Movies',               1
    UNION ALL SELECT 'Entertainment',  'Subscriptions',        2
    UNION ALL SELECT 'Entertainment',  'Hobbies',              3
    UNION ALL SELECT 'Travel',         'Flights',              1
    UNION ALL SELECT 'Travel',         'Hotels',               2
    UNION ALL SELECT 'Education',      'Courses',              1
    UNION ALL SELECT 'Education',      'Books',                2
    UNION ALL SELECT 'Fees & Charges', 'Bank Fees',            1
    UNION ALL SELECT 'Fees & Charges', 'Interest Paid',        2
) AS child
JOIN categories AS parent ON parent.name = child.parent AND parent.kind = 'expense' AND parent.parent_id IS NULL;
