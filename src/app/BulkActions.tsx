import { useState } from "react";
import { Minus, Plus, Tags, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CATEGORY_KINDS, type Category } from "@/db/repositories/categories";
import type { Tag } from "@/db/repositories/tags";
import { cn } from "@/lib/utils";
import { fieldClass } from "./formStyles";
import { TagPicker } from "./TagPicker";
import { categoryLabel } from "./transactionForm";

export function BulkActions({
  count,
  categories,
  tags,
  busy,
  onSetCategory,
  onAddTags,
  onRemoveTags,
  onDelete,
  onClear,
}: {
  count: number;
  categories: Category[];
  tags: Tag[];
  busy: boolean;
  /** `null` clears the category. */
  onSetCategory: (categoryId: number | null) => Promise<void>;
  onAddTags: (names: string[]) => Promise<void>;
  onRemoveTags: (names: string[]) => Promise<void>;
  onDelete: () => Promise<void>;
  onClear: () => void;
}) {
  const [category, setCategory] = useState("");
  const [tagNames, setTagNames] = useState<string[]>([]);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const knownTags = new Set(tags.map((t) => t.name.toLowerCase()));

  return (
    <div
      role="toolbar"
      aria-label="Bulk actions"
      className="bg-muted/50 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border px-3 py-2"
    >
      <span className="text-sm font-medium">{count} selected</span>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Category for selected transactions"
          className={cn(fieldClass, "h-8 w-56 py-1")}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Set category…</option>
          <option value="none">Uncategorised (clear)</option>
          {CATEGORY_KINDS.map((kind) => (
            <optgroup key={kind} label={kind === "expense" ? "Expense" : "Income"}>
              {categories
                .filter((c) => c.kind === kind && !c.isArchived)
                .map((c) => ({ c, label: categoryLabel(c, byId) }))
                .sort((x, y) => x.label.localeCompare(y.label))
                .map(({ c, label }) => (
                  <option key={c.id} value={c.id}>
                    {label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy || !category}
          onClick={() =>
            void onSetCategory(category === "none" ? null : Number(category)).then(() =>
              setCategory(""),
            )
          }
        >
          Apply
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Tags className="text-muted-foreground size-4" />
        <div className="w-56">
          <TagPicker tags={tags} value={tagNames} onChange={setTagNames} placeholder="Tags…" />
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy || tagNames.length === 0}
          onClick={() => void onAddTags(tagNames).then(() => setTagNames([]))}
        >
          <Plus />
          Add
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy || !tagNames.some((n) => knownTags.has(n.toLowerCase()))}
          onClick={() => void onRemoveTags(tagNames).then(() => setTagNames([]))}
        >
          <Minus />
          Remove
        </Button>
      </div>

      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="destructive"
          disabled={busy}
          onClick={() => void onDelete()}
        >
          <Trash2 />
          Delete
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClear}>
          <X />
          Clear selection
        </Button>
      </div>
    </div>
  );
}
