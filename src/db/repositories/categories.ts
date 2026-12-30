import { z } from "zod";
import { ConflictError, NotFoundError, ValidationError, withConstraintErrors } from "../errors";
import { NOW_SQL, Params, fromBool, toBool } from "../sql";
import type { SqlClient } from "../types";
import { parseInput } from "../validation";

export const CATEGORY_KINDS = ["income", "expense"] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

export interface Category {
  id: number;
  name: string;
  kind: CategoryKind;
  parentId: number | null;
  icon: string | null;
  color: string | null;
  sortOrder: number;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryNode extends Category {
  children: CategoryNode[];
}

const optionalText = z
  .string()
  .trim()
  .max(50)
  .nullish()
  .transform((v) => v || null);

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  kind: z.enum(CATEGORY_KINDS),
  parentId: z.number().int().positive().nullish().default(null),
  icon: optionalText,
  color: optionalText,
  sortOrder: z.number().int().default(0),
});
export type CategoryInput = z.input<typeof categoryInputSchema>;
/** Kind cannot change after creation because transactions depend on it. */
export type CategoryUpdate = Partial<Omit<CategoryInput, "kind">>;

interface CategoryRow {
  id: number;
  name: string;
  kind: CategoryKind;
  parent_id: number | null;
  icon: string | null;
  color: string | null;
  sort_order: number;
  is_archived: number;
  created_at: string;
  updated_at: string;
}

const SELECT_SQL = `SELECT id, name, kind, parent_id, icon, color, sort_order, is_archived, created_at, updated_at
  FROM categories`;

const mapRow = (row: CategoryRow): Category => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  parentId: row.parent_id,
  icon: row.icon,
  color: row.color,
  sortOrder: row.sort_order,
  isArchived: toBool(row.is_archived),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const duplicateName = (name: string) => `A category named "${name}" already exists at this level`;

export async function listCategories(
  db: SqlClient,
  options: { kind?: CategoryKind; includeArchived?: boolean } = {},
): Promise<Category[]> {
  const params = new Params();
  const where: string[] = [];
  if (options.kind) where.push(`kind = ${params.add(options.kind)}`);
  if (!options.includeArchived) where.push("is_archived = 0");
  const rows = await db.select<CategoryRow[]>(
    `${SELECT_SQL} ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY kind, sort_order, name`,
    params.values,
  );
  return rows.map(mapRow);
}

/** Nests a flat category list into parent → children trees, preserving input order. */
export function buildCategoryTree(categories: Category[]): CategoryNode[] {
  const nodes = new Map(categories.map((c) => [c.id, { ...c, children: [] } as CategoryNode]));
  const roots: CategoryNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId === null ? undefined : nodes.get(node.parentId);
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export async function getCategory(db: SqlClient, id: number): Promise<Category> {
  const [row] = await db.select<CategoryRow[]>(`${SELECT_SQL} WHERE id = $1`, [id]);
  if (!row) throw new NotFoundError("Category", id);
  return mapRow(row);
}

/** Categories support two levels: top-level parents and their direct children. */
async function assertValidParent(
  db: SqlClient,
  parentId: number,
  kind: CategoryKind,
  childId?: number,
): Promise<void> {
  if (parentId === childId) throw new ValidationError("A category cannot be its own parent");
  const parent = await getCategory(db, parentId);
  if (parent.kind !== kind) {
    throw new ValidationError(`Parent category must also be an ${kind} category`);
  }
  if (parent.parentId !== null) {
    throw new ValidationError("Sub-categories cannot have their own sub-categories");
  }
  if (childId !== undefined) {
    const [{ count }] = await db.select<{ count: number }[]>(
      "SELECT COUNT(*) AS count FROM categories WHERE parent_id = $1",
      [childId],
    );
    if (count > 0) {
      throw new ValidationError("A category with sub-categories cannot become a sub-category");
    }
  }
}

export async function createCategory(db: SqlClient, input: CategoryInput): Promise<Category> {
  const data = parseInput(categoryInputSchema, input);
  if (data.parentId !== null) await assertValidParent(db, data.parentId, data.kind);
  const result = await withConstraintErrors(
    () =>
      db.execute(
        `INSERT INTO categories (name, kind, parent_id, icon, color, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [data.name, data.kind, data.parentId, data.icon, data.color, data.sortOrder],
      ),
    { unique: duplicateName(data.name) },
  );
  return getCategory(db, result.lastInsertId!);
}

export async function updateCategory(
  db: SqlClient,
  id: number,
  update: CategoryUpdate,
): Promise<Category> {
  const current = await getCategory(db, id);
  const data = parseInput(categoryInputSchema, { ...current, ...update, kind: current.kind });
  if (data.parentId !== null && data.parentId !== current.parentId) {
    await assertValidParent(db, data.parentId, data.kind, id);
  }
  await withConstraintErrors(
    () =>
      db.execute(
        `UPDATE categories SET name = $1, parent_id = $2, icon = $3, color = $4, sort_order = $5,
         updated_at = ${NOW_SQL} WHERE id = $6`,
        [data.name, data.parentId, data.icon, data.color, data.sortOrder, id],
      ),
    { unique: duplicateName(data.name) },
  );
  return getCategory(db, id);
}

/**
 * Archiving hides a category from pickers but keeps its history.
 * Archiving a parent also archives its children; restoring a child also restores its parent.
 */
export async function setCategoryArchived(
  db: SqlClient,
  id: number,
  archived: boolean,
): Promise<void> {
  await getCategory(db, id);
  const related = archived
    ? "parent_id = $2"
    : "id = (SELECT parent_id FROM categories WHERE id = $2)";
  await db.execute(
    `UPDATE categories SET is_archived = $1, updated_at = ${NOW_SQL}
     WHERE id = $2 OR ${related}`,
    [fromBool(archived), id],
  );
}

/**
 * Merges `sourceId` into `targetId`: its transactions and sub-categories move to the target,
 * then the source is deleted.
 */
export async function mergeCategories(
  db: SqlClient,
  sourceId: number,
  targetId: number,
): Promise<void> {
  if (sourceId === targetId) throw new ValidationError("Choose a different category to merge into");
  const [source, target] = await Promise.all([
    getCategory(db, sourceId),
    getCategory(db, targetId),
  ]);
  if (source.kind !== target.kind) {
    throw new ValidationError("Categories must be of the same kind to merge");
  }
  if (target.parentId === source.id) {
    throw new ValidationError("A category cannot be merged into one of its own sub-categories");
  }
  const [{ count }] = await db.select<{ count: number }[]>(
    "SELECT COUNT(*) AS count FROM categories WHERE parent_id = $1",
    [sourceId],
  );
  if (count > 0) {
    if (target.parentId !== null) {
      throw new ValidationError(
        "Categories with sub-categories can only be merged into a top-level category",
      );
    }
    await withConstraintErrors(
      () =>
        db.execute(
          `UPDATE categories SET parent_id = $1, updated_at = ${NOW_SQL} WHERE parent_id = $2`,
          [targetId, sourceId],
        ),
      { unique: `"${target.name}" already has a sub-category with the same name` },
    );
  }
  await db.execute(
    `UPDATE transactions SET category_id = $1, updated_at = ${NOW_SQL} WHERE category_id = $2`,
    [targetId, sourceId],
  );
  await db.execute("DELETE FROM categories WHERE id = $1", [sourceId]);
}

/** Deletes an unused category. Categories with sub-categories or transactions must be archived. */
export async function deleteCategory(db: SqlClient, id: number): Promise<void> {
  const [{ count }] = await db.select<{ count: number }[]>(
    "SELECT COUNT(*) AS count FROM categories WHERE parent_id = $1",
    [id],
  );
  if (count > 0) {
    throw new ConflictError("This category has sub-categories. Delete or move them first.");
  }
  const result = await withConstraintErrors(
    () => db.execute("DELETE FROM categories WHERE id = $1", [id]),
    { foreignKey: "This category is used by transactions. Archive it instead of deleting." },
  );
  if (result.rowsAffected === 0) throw new NotFoundError("Category", id);
}
