// Loads realistic dummy transactions into a MyFinanceHub database for manual testing.
// Every generated transaction is tagged "sample-data" so it can be removed with --remove.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync, backup } from "node:sqlite";

const MARKER_TAG = "sample-data";
const USAGE =
  "Usage: node scripts/seed-dummy-data.mjs [database path] [--months N] [--remove]\n" +
  "Default database: %APPDATA%\\com.myfinancehub.app\\finance.db";

const ACCOUNTS = [
  { key: "bank", name: "HDFC", type: "bank", opening: 50_000_00 },
  { key: "savings", name: "ICICI Savings", type: "bank", opening: 2_00_000_00 },
  { key: "cash", name: "Cash", type: "cash", opening: 3_000_00 },
  { key: "card", name: "HDFC Credit Card", type: "credit_card", opening: 0 },
  { key: "wallet", name: "Paytm Wallet", type: "wallet", opening: 500_00 },
];
const TAGS = ["travel", "work", "family", "reimbursable", "weekend"];

function parseArgs(argv) {
  const options = { path: null, months: 12, remove: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--remove") options.remove = true;
    else if (arg === "--months") {
      options.months = Number(argv[++i]);
      if (!Number.isInteger(options.months) || options.months < 1 || options.months > 120) {
        throw new Error(`--months must be a whole number from 1 to 120.\n${USAGE}`);
      }
    } else if (!arg.startsWith("--") && !options.path) options.path = arg;
    else throw new Error(USAGE);
  }
  if (!options.path) {
    if (!process.env.APPDATA) throw new Error(`No database path given.\n${USAGE}`);
    options.path = join(process.env.APPDATA, "com.myfinancehub.app", "finance.db");
  }
  return options;
}

// Deterministic PRNG so repeated runs produce the same data shape.
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n) => String(n).padStart(2, "0");
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function generate(months, today, rand) {
  const int = (min, max) => Math.floor(min + rand() * (max - min + 1));
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const rupees = (min, max) => int(min * 100, max * 100);
  const chance = (p) => rand() < p;
  const out = [];

  for (let back = months - 1; back >= 0; back--) {
    const first = new Date(today.getFullYear(), today.getMonth() - back, 1);
    const year = first.getFullYear();
    const month = first.getMonth();
    const lastDay = new Date(year, month + 1, 0).getDate();
    const day = (d) => isoDate(new Date(year, month, Math.min(d, lastDay)));
    const anyDay = () => day(int(1, lastDay));
    const add = (t) => out.push({ tags: [], note: null, ...t });
    const expense = (category, account, payee, amount, date = anyDay(), extra = {}) =>
      add({ type: "expense", category, account, payee, amount, date, ...extra });

    add({
      type: "income",
      category: "Salary",
      account: "bank",
      payee: "Acme Corp",
      amount: 1_25_000_00,
      date: day(1),
      note: "Monthly salary",
    });
    expense("Housing › Rent", "bank", "Landlord", 28_000_00, day(5));
    expense("Housing › Maintenance", "bank", "Society", 2_500_00, day(7));
    expense("Utilities › Electricity", "bank", "BESCOM", rupees(1_200, 3_800), day(int(8, 14)));
    expense("Utilities › Internet", "card", "ACT Fibernet", 1_179_00, day(10));
    expense("Utilities › Mobile", "card", "Airtel", 599_00, day(12));
    expense("Entertainment › Subscriptions", "card", "Netflix", 649_00, day(15));
    expense("Entertainment › Subscriptions", "card", "Spotify", 119_00, day(18));
    expense("Health › Fitness", "card", "Cult.fit", 2_000_00, day(3));

    for (let i = int(5, 8); i > 0; i--)
      expense(
        "Food & Dining › Groceries",
        pick(["card", "bank", "wallet"]),
        pick(["BigBasket", "DMart", "Blinkit", "Zepto", "Reliance Fresh"]),
        rupees(300, 4_500),
        anyDay(),
        { tags: chance(0.15) ? ["family"] : [] },
      );
    for (let i = int(6, 12); i > 0; i--)
      expense(
        "Food & Dining › Food Delivery",
        pick(["card", "wallet"]),
        pick(["Swiggy", "Zomato"]),
        rupees(180, 1_200),
        anyDay(),
        { tags: chance(0.3) ? ["weekend"] : [] },
      );
    for (let i = int(2, 4); i > 0; i--)
      expense(
        "Food & Dining › Restaurants",
        pick(["card", "cash"]),
        pick(["Truffles", "Toit", "MTR", "Social", "Barbeque Nation"]),
        rupees(600, 4_000),
        anyDay(),
        { tags: chance(0.5) ? ["weekend"] : chance(0.3) ? ["work", "reimbursable"] : [] },
      );
    for (let i = int(2, 4); i > 0; i--)
      expense(
        "Transportation › Fuel",
        "card",
        pick(["Indian Oil", "HP Petrol", "Shell"]),
        rupees(1_500, 3_500),
      );
    for (let i = int(4, 9); i > 0; i--)
      expense(
        "Transportation › Cab",
        pick(["wallet", "card", "cash"]),
        pick(["Uber", "Ola", "Rapido"]),
        rupees(90, 750),
        anyDay(),
        { tags: chance(0.25) ? ["work", "reimbursable"] : [] },
      );
    for (let i = int(1, 3); i > 0; i--)
      expense(
        pick(["Shopping › Clothing", "Shopping › Household", "Shopping › Electronics"]),
        "card",
        pick(["Amazon", "Flipkart", "Myntra", "Croma", "IKEA"]),
        rupees(500, 9_000),
      );
    for (let i = int(3, 6); i > 0; i--)
      expense(
        pick(["Personal Care", "Miscellaneous", "Food & Dining"]),
        "cash",
        pick(["Local store", "Chai stall", "Salon", "Bakery"]),
        rupees(40, 900),
      );
    if (chance(0.5))
      expense(
        "Health › Pharmacy",
        pick(["cash", "wallet"]),
        pick(["Apollo Pharmacy", "MedPlus"]),
        rupees(150, 2_500),
      );
    if (chance(0.25))
      expense("Health › Medical", "card", "Manipal Hospital", rupees(800, 6_000), anyDay(), {
        tags: ["family"],
      });
    if (chance(0.3))
      expense("Entertainment › Movies", "card", "PVR Cinemas", rupees(400, 1_400), anyDay(), {
        tags: ["weekend"],
      });
    if (chance(0.2)) expense("Education › Books", "card", "Amazon Kindle", rupees(200, 900));
    if (chance(0.2))
      expense(
        "Gifts & Donations",
        "bank",
        pick(["Birthday gift", "Temple donation", "GiveIndia"]),
        rupees(500, 5_000),
        anyDay(),
        { tags: ["family"] },
      );
    if (chance(0.15))
      expense("Fees & Charges › Bank Fees", "bank", "HDFC Bank", rupees(100, 600), anyDay(), {
        note: "Service charge",
      });

    if (month % 3 === 2)
      add({
        type: "income",
        category: "Interest",
        account: "savings",
        payee: "ICICI Bank",
        amount: rupees(1_500, 3_500),
        date: day(lastDay),
        note: "Quarterly interest",
      });
    if (chance(0.3))
      add({
        type: "income",
        category: "Freelance",
        account: "bank",
        payee: pick(["Upwork client", "Design gig", "Consulting"]),
        amount: rupees(8_000, 40_000),
        date: anyDay(),
        tags: ["work"],
      });
    if (chance(0.2))
      add({
        type: "income",
        category: "Dividends",
        account: "savings",
        payee: pick(["Infosys", "TCS", "HDFC AMC"]),
        amount: rupees(300, 4_000),
        date: anyDay(),
      });
    if (chance(0.2))
      add({
        type: "income",
        category: "Refunds",
        account: "card",
        payee: "Amazon",
        amount: rupees(300, 3_000),
        date: anyDay(),
        note: "Order returned",
      });
    if (month === 2)
      add({
        type: "income",
        category: "Bonus",
        account: "bank",
        payee: "Acme Corp",
        amount: 1_50_000_00,
        date: day(28),
        note: "Annual bonus",
      });
    if (month === 3)
      expense("Insurance › Health Insurance", "bank", "Star Health", 18_500_00, day(10), {
        tags: ["family"],
      });
    if (month === 6)
      expense("Insurance › Vehicle Insurance", "bank", "ICICI Lombard", 9_800_00, day(15));
    if (month === 4 || month === 9) {
      const trip = { tags: ["travel"] };
      expense(
        "Transportation › Public Transport",
        "card",
        "IndiGo",
        rupees(7_000, 16_000),
        day(10),
        { ...trip, note: "Flight tickets" },
      );
      expense(
        "Miscellaneous",
        "card",
        pick(["Taj Hotels", "OYO", "Airbnb"]),
        rupees(9_000, 30_000),
        day(17),
        { ...trip, note: "Hotel stay" },
      );
      for (let i = int(3, 6); i > 0; i--)
        expense(
          "Food & Dining › Restaurants",
          pick(["card", "cash"]),
          pick(["Beach shack", "Local dhaba", "Cafe"]),
          rupees(400, 3_000),
          day(int(17, 21)),
          trip,
        );
    }

    // Fund cash, wallet and card from the bank so their balances track real spending.
    const monthKey = `${year}-${pad(month + 1)}`;
    const net = (key) =>
      out
        .filter((t) => t.account === key && t.date.startsWith(monthKey))
        .reduce((sum, t) => sum + (t.type === "income" ? -t.amount : t.amount), 0);
    const roundUp = (amount, step) => Math.ceil(amount / step) * step;
    const cashNeed = roundUp(net("cash"), 1_000_00);
    add({
      type: "transfer",
      account: "bank",
      toAccount: "cash",
      payee: "ATM withdrawal",
      amount: roundUp(cashNeed / 2, 500_00),
      date: day(2),
    });
    add({
      type: "transfer",
      account: "bank",
      toAccount: "cash",
      payee: "ATM withdrawal",
      amount: roundUp(cashNeed / 2, 500_00),
      date: day(16),
    });
    add({
      type: "transfer",
      account: "bank",
      toAccount: "wallet",
      payee: "Wallet top-up",
      amount: roundUp(net("wallet"), 500_00),
      date: day(1),
    });
    add({
      type: "transfer",
      account: "bank",
      toAccount: "card",
      payee: "Credit card bill",
      amount: net("card"),
      date: day(lastDay),
    });
    add({
      type: "transfer",
      account: "bank",
      toAccount: "savings",
      payee: "Monthly savings",
      amount: 25_000_00,
      date: day(2),
    });
  }

  const cutoff = isoDate(today);
  return out
    .filter((t) => t.date <= cutoff && t.amount > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

function ensureAccounts(db) {
  const find = db.prepare("SELECT id FROM accounts WHERE name = ?");
  const insert = db.prepare("INSERT INTO accounts (name, type, opening_balance) VALUES (?, ?, ?)");
  const ids = {};
  for (const account of ACCOUNTS) {
    ids[account.key] =
      find.get(account.name)?.id ??
      Number(insert.run(account.name, account.type, account.opening).lastInsertRowid);
  }
  return ids;
}

function ensureTags(db, names) {
  const find = db.prepare("SELECT id FROM tags WHERE name = ?");
  const insert = db.prepare("INSERT INTO tags (name) VALUES (?)");
  return Object.fromEntries(
    names.map((name) => [name, find.get(name)?.id ?? Number(insert.run(name).lastInsertRowid)]),
  );
}

function categoryResolver(db) {
  const rows = db.prepare("SELECT id, name, kind, parent_id FROM categories").all();
  const byId = new Map(rows.map((row) => [row.id, row]));
  const paths = new Map(
    rows.map((row) => {
      const parent = row.parent_id ? byId.get(row.parent_id) : null;
      return [`${row.kind}:${parent ? `${parent.name} › ` : ""}${row.name}`.toLowerCase(), row.id];
    }),
  );
  return (kind, path) => {
    const id = paths.get(`${kind}:${path}`.toLowerCase());
    if (id === undefined) throw new Error(`Category not found: ${kind} "${path}"`);
    return id;
  };
}

function removeSampleData(db) {
  const tag = db.prepare("SELECT id FROM tags WHERE name = ?").get(MARKER_TAG);
  if (!tag) return 0;
  const { changes } = db
    .prepare(
      "DELETE FROM transactions WHERE id IN (SELECT transaction_id FROM transaction_tags WHERE tag_id = ?)",
    )
    .run(tag.id);
  db.prepare("DELETE FROM tags WHERE id = ?").run(tag.id);
  return Number(changes);
}

function insertSampleData(db, months) {
  const accounts = ensureAccounts(db);
  const tags = ensureTags(db, [MARKER_TAG, ...TAGS]);
  const category = categoryResolver(db);
  const insert = db.prepare(
    `INSERT INTO transactions (date, type, amount, account_id, to_account_id, category_id, payee, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const tag = db.prepare(
    "INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id) VALUES (?, ?)",
  );

  const rows = generate(months, new Date(), mulberry32(20261231));
  for (const t of rows) {
    const { lastInsertRowid } = insert.run(
      t.date,
      t.type,
      t.amount,
      accounts[t.account],
      t.type === "transfer" ? accounts[t.toAccount] : null,
      t.type === "transfer" ? null : category(t.type, t.category),
      t.payee,
      t.note,
    );
    for (const name of [MARKER_TAG, ...t.tags]) tag.run(lastInsertRowid, tags[name]);
  }
  return rows;
}

async function main() {
  const { path, months, remove } = parseArgs(process.argv.slice(2));
  const dbPath = resolve(path);
  if (!existsSync(dbPath))
    throw new Error(`Database does not exist: ${dbPath}\nRun the app once first.`);

  const db = new DatabaseSync(dbPath);
  try {
    db.exec("PRAGMA foreign_keys = ON");
    const backupPath = `${dbPath}.${new Date().toISOString().replaceAll(":", "-")}.bak`;
    await backup(db, backupPath);
    console.log(`Database backup: ${backupPath}`);

    db.exec("BEGIN IMMEDIATE");
    try {
      const removed = removeSampleData(db);
      if (removed) console.log(`Removed ${removed} existing sample transactions.`);
      if (!remove) {
        const rows = insertSampleData(db, months);
        const counts = Object.groupBy(rows, (t) => t.type);
        console.log(
          `Inserted ${rows.length} sample transactions (${rows[0]?.date} to ${rows.at(-1)?.date}): ` +
            Object.entries(counts)
              .map(([type, list]) => `${list.length} ${type}`)
              .join(", "),
        );
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  } finally {
    db.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
