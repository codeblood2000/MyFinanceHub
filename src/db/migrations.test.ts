import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MIGRATIONS_DIR, createTestDb, migrationFiles } from "@/test/testDb";
import { buildCategoryTree, listCategories } from "./repositories/categories";

describe("migrations", () => {
  it("registers every migration file in lib.rs with sequential versions", () => {
    const libRs = readFileSync(path.join(MIGRATIONS_DIR, "../src/lib.rs"), "utf8");
    const registered = [...libRs.matchAll(/version: (\d+),[\s\S]*?migrations\/([\w.]+\.sql)/g)].map(
      ([, version, file]) => ({ version: Number(version), file }),
    );
    expect(registered).toEqual(migrationFiles().map((file, i) => ({ version: i + 1, file })));
  });

  it("seeds every default sub-category under an expense parent", async () => {
    const db = createTestDb();
    const tree = buildCategoryTree(await listCategories(db, { kind: "expense" }));
    const food = tree.find((c) => c.name === "Food & Dining");
    expect(food?.children.map((c) => c.name)).toEqual([
      "Groceries",
      "Restaurants",
      "Food Delivery",
    ]);
    // Sub-categories whose parent name didn't match would be silently dropped by the seed JOIN.
    expect(tree.flatMap((c) => c.children)).toHaveLength(33);
    expect(await listCategories(db, { kind: "income" })).toContainEqual(
      expect.objectContaining({ name: "Salary", parentId: null }),
    );
  });
});
