import { z } from "zod";
import { NotFoundError, ValidationError, withConstraintErrors } from "../errors";
import { Params } from "../sql";
import type { SqlClient } from "../types";
import { parseInput } from "../validation";

export interface Tag {
  id: number;
  name: string;
  color: string | null;
  createdAt: string;
  /** Number of transactions using this tag. */
  usageCount: number;
}

/** Tag names are trimmed and a leading "#" is dropped, so "#Goa Trip" is stored as "Goa Trip". */
const tagNameSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/^#+/, "").trim())
  .pipe(z.string().min(1, "Tag name is required").max(50));

export const tagInputSchema = z.object({
  name: tagNameSchema,
  color: z
    .string()
    .trim()
    .max(50)
    .nullish()
    .transform((v) => v || null),
});
export type TagInput = z.input<typeof tagInputSchema>;
export type TagUpdate = Partial<TagInput>;

interface TagRow {
  id: number;
  name: string;
  color: string | null;
  created_at: string;
  usage_count: number;
}

const SELECT_SQL = `SELECT t.id, t.name, t.color, t.created_at,
    (SELECT COUNT(*) FROM transaction_tags tt WHERE tt.tag_id = t.id) AS usage_count
  FROM tags t`;

const mapRow = (row: TagRow): Tag => ({
  id: row.id,
  name: row.name,
  color: row.color,
  createdAt: row.created_at,
  usageCount: row.usage_count,
});

const duplicateName = (name: string) => `A tag named "${name}" already exists`;

export async function listTags(db: SqlClient): Promise<Tag[]> {
  const rows = await db.select<TagRow[]>(`${SELECT_SQL} ORDER BY t.name`);
  return rows.map(mapRow);
}

export async function getTag(db: SqlClient, id: number): Promise<Tag> {
  const [row] = await db.select<TagRow[]>(`${SELECT_SQL} WHERE t.id = $1`, [id]);
  if (!row) throw new NotFoundError("Tag", id);
  return mapRow(row);
}

export async function createTag(db: SqlClient, input: TagInput): Promise<Tag> {
  const data = parseInput(tagInputSchema, input);
  const result = await withConstraintErrors(
    () => db.execute("INSERT INTO tags (name, color) VALUES ($1, $2)", [data.name, data.color]),
    { unique: duplicateName(data.name) },
  );
  return getTag(db, result.lastInsertId!);
}

/** Returns tags for the given names (case-insensitive), creating any that don't exist yet. */
export async function getOrCreateTags(db: SqlClient, names: string[]): Promise<Tag[]> {
  const byKey = new Map<string, string>();
  for (const name of names.map((n) => parseInput(tagNameSchema, n))) {
    if (!byKey.has(name.toLowerCase())) byKey.set(name.toLowerCase(), name);
  }
  const unique = [...byKey.values()];
  if (unique.length === 0) return [];
  const insert = new Params();
  await db.execute(
    `INSERT OR IGNORE INTO tags (name) VALUES ${unique.map((n) => `(${insert.add(n)})`).join(", ")}`,
    insert.values,
  );
  const select = new Params();
  const rows = await db.select<TagRow[]>(
    `${SELECT_SQL} WHERE t.name IN (${select.addAll(unique)}) ORDER BY t.name`,
    select.values,
  );
  return rows.map(mapRow);
}

export async function updateTag(db: SqlClient, id: number, update: TagUpdate): Promise<Tag> {
  const current = await getTag(db, id);
  const data = parseInput(tagInputSchema, { ...current, ...update });
  await withConstraintErrors(
    () =>
      db.execute("UPDATE tags SET name = $1, color = $2 WHERE id = $3", [
        data.name,
        data.color,
        id,
      ]),
    { unique: duplicateName(data.name) },
  );
  return getTag(db, id);
}

/** Moves every use of `sourceId` onto `targetId`, then deletes the source tag. */
export async function mergeTags(db: SqlClient, sourceId: number, targetId: number): Promise<Tag> {
  if (sourceId === targetId) throw new ValidationError("Choose a different tag to merge into");
  await Promise.all([getTag(db, sourceId), getTag(db, targetId)]);
  await db.execute(
    `INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id)
     SELECT transaction_id, $1 FROM transaction_tags WHERE tag_id = $2`,
    [targetId, sourceId],
  );
  await deleteTag(db, sourceId);
  return getTag(db, targetId);
}

/** Deletes a tag and removes it from all transactions. */
export async function deleteTag(db: SqlClient, id: number): Promise<void> {
  const result = await db.execute("DELETE FROM tags WHERE id = $1", [id]);
  if (result.rowsAffected === 0) throw new NotFoundError("Tag", id);
}
