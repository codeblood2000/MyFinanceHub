import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/test/testDb";
import { ConflictError, ValidationError } from "../errors";
import type { SqlClient } from "../types";
import { createAccount } from "./accounts";
import {
  buildCategoryTree,
  createCategory,
  deleteCategory,
  getCategory,
  listCategories,
  setCategoryArchived,
  updateCategory,
  type Category,
} from "./categories";
import { createTransaction } from "./transactions";

let db: SqlClient;
beforeEach(() => {
  const testDb = createTestDb();
  // Start from an empty category list instead of the seeded defaults.
  testDb.raw.exec("DELETE FROM categories WHERE parent_id IS NOT NULL; DELETE FROM categories;");
  db = testDb;
});

describe("categories repository", () => {
  it("creates a sub-category under a parent of the same kind", async () => {
    const food = await createCategory(db, { name: "Food", kind: "expense", color: "#f00" });
    const groceries = await createCategory(db, {
      name: "Groceries",
      kind: "expense",
      parentId: food.id,
    });
    expect(groceries).toMatchObject({ parentId: food.id, icon: null, isArchived: false });
  });

  it("enforces parent rules", async () => {
    const food = await createCategory(db, { name: "Food", kind: "expense" });
    const salary = await createCategory(db, { name: "Salary", kind: "income" });
    const groceries = await createCategory(db, {
      name: "Groceries",
      kind: "expense",
      parentId: food.id,
    });

    await expect(
      createCategory(db, { name: "Bonus", kind: "income", parentId: food.id }),
    ).rejects.toThrow(ValidationError);
    await expect(
      createCategory(db, { name: "Veg", kind: "expense", parentId: groceries.id }),
    ).rejects.toThrow(/cannot have their own sub-categories/);
    await expect(updateCategory(db, food.id, { parentId: food.id })).rejects.toThrow(
      ValidationError,
    );

    const other = await createCategory(db, { name: "Other", kind: "expense" });
    await expect(updateCategory(db, food.id, { parentId: other.id })).rejects.toThrow(
      /with sub-categories/,
    );
    expect(salary.parentId).toBeNull();
  });

  it("requires sibling names to be unique, but allows the same name under different parents", async () => {
    const food = await createCategory(db, { name: "Food", kind: "expense" });
    const travel = await createCategory(db, { name: "Travel", kind: "expense" });
    await createCategory(db, { name: "Other", kind: "expense", parentId: food.id });
    await createCategory(db, { name: "Other", kind: "expense", parentId: travel.id });
    await createCategory(db, { name: "Food", kind: "income" });

    await expect(
      createCategory(db, { name: "other", kind: "expense", parentId: food.id }),
    ).rejects.toThrow(ConflictError);
    await expect(createCategory(db, { name: "FOOD", kind: "expense" })).rejects.toThrow(
      ConflictError,
    );
  });

  it("archives a parent together with its children and restores a child's parent", async () => {
    const food = await createCategory(db, { name: "Food", kind: "expense" });
    const groceries = await createCategory(db, {
      name: "Groceries",
      kind: "expense",
      parentId: food.id,
    });

    await setCategoryArchived(db, food.id, true);
    expect(await listCategories(db)).toEqual([]);

    await setCategoryArchived(db, groceries.id, false);
    expect((await getCategory(db, food.id)).isArchived).toBe(false);
    expect((await getCategory(db, groceries.id)).isArchived).toBe(false);
  });

  it("refuses to delete categories that have children or transactions", async () => {
    const food = await createCategory(db, { name: "Food", kind: "expense" });
    const groceries = await createCategory(db, {
      name: "Groceries",
      kind: "expense",
      parentId: food.id,
    });
    const account = await createAccount(db, { name: "Cash", type: "cash" });
    await createTransaction(db, {
      date: "2026-12-01",
      type: "expense",
      amount: 100,
      accountId: account.id,
      categoryId: groceries.id,
    });

    await expect(deleteCategory(db, food.id)).rejects.toThrow(/sub-categories/);
    await expect(deleteCategory(db, groceries.id)).rejects.toThrow(/used by transactions/);
  });
});

describe("buildCategoryTree", () => {
  const category = (id: number, parentId: number | null): Category => ({
    id,
    parentId,
    name: `c${id}`,
    kind: "expense",
    icon: null,
    color: null,
    sortOrder: 0,
    isArchived: false,
    createdAt: "",
    updatedAt: "",
  });

  it("nests children under parents and keeps orphans at the root", () => {
    const tree = buildCategoryTree([
      category(1, null),
      category(2, 1),
      category(3, 99),
      category(4, 1),
    ]);
    expect(tree.map((n) => [n.id, n.children.map((c) => c.id)])).toEqual([
      [1, [2, 4]],
      [3, []],
    ]);
  });
});
