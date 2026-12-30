import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/test/testDb";
import { ConflictError, ValidationError } from "../errors";
import type { SqlClient } from "../types";
import { createAccount } from "./accounts";
import {
  createTag,
  deleteTag,
  getOrCreateTags,
  getTag,
  listTags,
  mergeTags,
  updateTag,
} from "./tags";
import { createTransaction, getTransaction } from "./transactions";

let db: SqlClient;
beforeEach(() => {
  db = createTestDb();
});

describe("tags repository", () => {
  it("normalises names and rejects case-insensitive duplicates", async () => {
    const tag = await createTag(db, { name: "  #Goa Trip " });
    expect(tag).toMatchObject({ name: "Goa Trip", color: null, usageCount: 0 });
    await expect(createTag(db, { name: "goa trip" })).rejects.toThrow(ConflictError);
    await expect(createTag(db, { name: "#" })).rejects.toThrow(ValidationError);
  });

  it("getOrCreateTags reuses existing tags and de-duplicates input", async () => {
    const existing = await createTag(db, { name: "Office" });
    const tags = await getOrCreateTags(db, ["office", "#vacation", "Vacation", "tax"]);
    expect(tags.map((t) => t.name)).toEqual(["Office", "tax", "vacation"]);
    expect(tags[0].id).toBe(existing.id);
    expect(await listTags(db)).toHaveLength(3);
    expect(await getOrCreateTags(db, [])).toEqual([]);
  });

  it("rejects renaming to an existing name", async () => {
    await createTag(db, { name: "A" });
    const b = await createTag(db, { name: "B" });
    await expect(updateTag(db, b.id, { name: "a" })).rejects.toThrow(ConflictError);
    expect(await updateTag(db, b.id, { color: "#123456" })).toMatchObject({
      name: "B",
      color: "#123456",
    });
  });

  it("deleting a tag removes it from transactions and usage counts reflect links", async () => {
    const tags = await getOrCreateTags(db, ["keep", "drop"]);
    const keep = tags.find((t) => t.name === "keep")!;
    const drop = tags.find((t) => t.name === "drop")!;
    const account = await createAccount(db, { name: "Cash", type: "cash" });
    const txn = await createTransaction(db, {
      date: "2026-12-01",
      type: "expense",
      amount: 100,
      accountId: account.id,
      tagIds: [keep.id, drop.id],
    });
    expect((await listTags(db)).map((t) => t.usageCount)).toEqual([1, 1]);

    await deleteTag(db, drop.id);
    expect((await getTransaction(db, txn.id)).tagIds).toEqual([keep.id]);
  });

  it("merges a tag into another without duplicating links", async () => {
    const [both, source, target] = await getOrCreateTags(db, ["both", "source", "target"]);
    const account = await createAccount(db, { name: "Cash", type: "cash" });
    const base = {
      date: "2026-12-01",
      type: "expense" as const,
      amount: 100,
      accountId: account.id,
    };
    const a = await createTransaction(db, { ...base, tagIds: [source.id, target.id] });
    const b = await createTransaction(db, { ...base, tagIds: [source.id, both.id] });

    const merged = await mergeTags(db, source.id, target.id);

    expect(merged).toMatchObject({ id: target.id, usageCount: 2 });
    expect((await getTransaction(db, a.id)).tagIds).toEqual([target.id]);
    expect((await getTransaction(db, b.id)).tagIds).toEqual([both.id, target.id]);
    await expect(getTag(db, source.id)).rejects.toThrow(/not found/);
    await expect(mergeTags(db, target.id, target.id)).rejects.toThrow(ValidationError);
  });
});
