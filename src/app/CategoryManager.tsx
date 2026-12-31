import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Archive, Check, GitMerge, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import {
  buildCategoryTree,
  createCategory,
  deleteCategory,
  listCategories,
  mergeCategories,
  setCategoryArchived,
  updateCategory,
  type Category,
  type CategoryKind,
  type CategoryNode,
} from "@/db/repositories/categories";
import { cn } from "@/lib/utils";
import { CATEGORY_ICON_NAMES, categoryIcon } from "./categoryIcons";
import { CategoryIcon, ColorField, ErrorAlert, IconAction } from "./components";
import {
  errorMessage,
  fieldClass,
  fillHeightClass,
  formCardClass,
  formListGridClass,
  labelClass,
  listBodyClass,
  listCardClass,
} from "./formStyles";

type Mode =
  { type: "create" } | { type: "edit"; category: Category } | { type: "merge"; category: Category };

interface CategoryForm {
  name: string;
  parentId: number | null;
  icon: string | null;
  color: string | null;
}

const emptyForm = (parentId: number | null = null): CategoryForm => ({
  name: "",
  parentId,
  icon: null,
  color: null,
});

const KIND_LABELS: Record<CategoryKind, string> = { expense: "Expense", income: "Income" };

export function CategoryManager() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [kind, setKind] = useState<CategoryKind>("expense");
  const [showArchived, setShowArchived] = useState(false);
  const [mode, setMode] = useState<Mode>({ type: "create" });
  const [form, setForm] = useState<CategoryForm>(emptyForm);
  const [mergeTargetId, setMergeTargetId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const mergeRef = useRef<HTMLSelectElement>(null);
  const focusSoon = (ref: { current: HTMLElement | null }) =>
    requestAnimationFrame(() => ref.current?.focus());

  async function refresh() {
    const db = await getDb();
    setCategories(await listCategories(db, { includeArchived: true }));
  }

  useEffect(() => {
    getDb()
      .then((db) => listCategories(db, { includeArchived: true }))
      .then(setCategories)
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  const ofKind = useMemo(() => categories.filter((c) => c.kind === kind), [categories, kind]);
  const tree = useMemo(
    () => buildCategoryTree(ofKind.filter((c) => showArchived || !c.isArchived)),
    [ofKind, showArchived],
  );
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const hasChildren = (id: number) => categories.some((c) => c.parentId === id);

  const editing = mode.type === "edit" ? mode.category : null;
  const parentOptions = ofKind.filter(
    (c) => c.parentId === null && c.id !== editing?.id && (!c.isArchived || c.id === form.parentId),
  );

  const merging = mode.type === "merge" ? mode.category : null;
  const mergeTargets = merging
    ? ofKind.filter(
        (c) =>
          c.id !== merging.id &&
          c.parentId !== merging.id &&
          (!hasChildren(merging.id) || c.parentId === null),
      )
    : [];

  function reset(nextKind: CategoryKind = kind) {
    setKind(nextKind);
    setMode({ type: "create" });
    setForm(emptyForm());
    setMergeTargetId(null);
    setError(null);
  }

  function startCreate(parent: Category | null) {
    setMode({ type: "create" });
    setForm({ ...emptyForm(parent?.id ?? null), color: parent?.color ?? null });
    setError(null);
    focusSoon(nameRef);
  }

  function startEdit(category: Category) {
    setMode({ type: "edit", category });
    setForm({
      name: category.name,
      parentId: category.parentId,
      icon: category.icon,
      color: category.color,
    });
    setError(null);
    focusSoon(nameRef);
  }

  function startMerge(category: Category) {
    setMode({ type: "merge", category });
    setMergeTargetId(null);
    setError(null);
    focusSoon(mergeRef);
  }

  async function run(action: () => Promise<void>) {
    setSaving(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const db = await getDb();
      if (mode.type === "merge") {
        if (mergeTargetId === null) throw new Error("Choose a category to merge into");
        const target = byId.get(mergeTargetId)!;
        const prompt = `Merge "${mode.category.name}" into "${target.name}"? Its transactions and sub-categories move to "${target.name}" and "${mode.category.name}" is deleted.`;
        if (!window.confirm(prompt)) return;
        await mergeCategories(db, mode.category.id, mergeTargetId);
      } else if (mode.type === "edit") {
        await updateCategory(db, mode.category.id, form);
      } else {
        const siblings = ofKind.filter((c) => c.parentId === form.parentId);
        const sortOrder = Math.max(0, ...siblings.map((c) => c.sortOrder)) + 1;
        await createCategory(db, { ...form, kind, sortOrder });
      }
      reset();
      await refresh();
    });
  }

  function toggleArchived(category: Category) {
    void run(async () => {
      const db = await getDb();
      await setCategoryArchived(db, category.id, !category.isArchived);
      await refresh();
    });
  }

  function remove(category: Category) {
    if (!window.confirm(`Delete "${category.name}"? This cannot be undone.`)) return;
    void run(async () => {
      const db = await getDb();
      await deleteCategory(db, category.id);
      if (mode.type !== "create" && mode.category.id === category.id) reset();
      await refresh();
    });
  }

  function renderNode(node: CategoryNode, depth: number) {
    return (
      <li key={node.id}>
        <div
          className={cn(
            "hover:bg-muted/50 flex items-center gap-2 rounded-md py-1.5 pr-1",
            depth === 0 ? "pl-2" : "pl-9",
            (mode.type === "edit" || mode.type === "merge") &&
              mode.category.id === node.id &&
              "bg-muted",
          )}
        >
          <CategoryIcon icon={node.icon} color={node.color} />
          <span className={cn("min-w-0 flex-1 truncate", depth === 0 && "font-medium")}>
            {node.name}
          </span>
          {node.isArchived && <Badge variant="secondary">Archived</Badge>}
          <div className="flex items-center">
            {depth === 0 && !node.isArchived && (
              <IconAction
                label={`Add sub-category to ${node.name}`}
                onClick={() => startCreate(node)}
              >
                <Plus />
              </IconAction>
            )}
            <IconAction label={`Edit ${node.name}`} onClick={() => startEdit(node)}>
              <Pencil />
            </IconAction>
            <IconAction label={`Merge ${node.name} into…`} onClick={() => startMerge(node)}>
              <GitMerge />
            </IconAction>
            <IconAction
              label={`${node.isArchived ? "Restore" : "Archive"} ${node.name}`}
              onClick={() => toggleArchived(node)}
            >
              {node.isArchived ? <RotateCcw /> : <Archive />}
            </IconAction>
            <IconAction label={`Delete ${node.name}`} onClick={() => remove(node)}>
              <Trash2 />
            </IconAction>
          </div>
        </div>
        {node.children.length > 0 && (
          <ul>{node.children.map((child) => renderNode(child, depth + 1))}</ul>
        )}
      </li>
    );
  }

  const formTitle =
    mode.type === "merge"
      ? `Merge "${mode.category.name}"`
      : mode.type === "edit"
        ? "Edit category"
        : form.parentId !== null
          ? `Add sub-category to ${byId.get(form.parentId)?.name ?? ""}`
          : `Add ${KIND_LABELS[kind].toLowerCase()} category`;

  return (
    <section className={cn("space-y-4", fillHeightClass)}>
      <ErrorAlert message={error} />
      <div className={formListGridClass}>
        <Card className={listCardClass}>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
            <div className="bg-muted inline-flex rounded-lg p-1" role="tablist">
              {(Object.keys(KIND_LABELS) as CategoryKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={kind === k}
                  className={cn(
                    "rounded-md px-3 py-1 text-sm transition-colors",
                    kind === k ? "bg-background font-medium shadow-sm" : "text-muted-foreground",
                  )}
                  onClick={() => reset(k)}
                >
                  {KIND_LABELS[k]}
                </button>
              ))}
            </div>
            <label className="text-muted-foreground flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(event) => setShowArchived(event.target.checked)}
              />
              Show archived
            </label>
          </CardHeader>
          <CardContent className={listBodyClass}>
            {loading ? (
              <p className="text-muted-foreground py-6 text-center">Loading categories…</p>
            ) : tree.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center">No categories yet.</p>
            ) : (
              <ul className="space-y-0.5">{tree.map((node) => renderNode(node, 0))}</ul>
            )}
          </CardContent>
        </Card>

        <Card className={formCardClass}>
          <CardHeader>
            <CardTitle>{formTitle}</CardTitle>
            {mode.type === "merge" && (
              <CardDescription>
                Transactions and sub-categories move to the chosen category, then this category is
                deleted.
              </CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleSubmit}>
              {mode.type === "merge" ? (
                <label className={labelClass}>
                  Merge into
                  <select
                    required
                    ref={mergeRef}
                    className={fieldClass}
                    value={mergeTargetId ?? ""}
                    onChange={(event) =>
                      setMergeTargetId(event.target.value ? Number(event.target.value) : null)
                    }
                  >
                    <option value="">Choose a category…</option>
                    {mergeTargets.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.parentId === null ? c.name : `${byId.get(c.parentId)?.name} › ${c.name}`}
                        {c.isArchived ? " (archived)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <>
                  <label className={labelClass}>
                    Name
                    <input
                      required
                      ref={nameRef}
                      maxLength={100}
                      autoComplete="off"
                      className={fieldClass}
                      value={form.name}
                      onChange={(event) => setForm({ ...form, name: event.target.value })}
                    />
                  </label>
                  <label className={labelClass}>
                    Parent
                    <select
                      className={fieldClass}
                      disabled={editing !== null && hasChildren(editing.id)}
                      value={form.parentId ?? ""}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          parentId: event.target.value ? Number(event.target.value) : null,
                        })
                      }
                    >
                      <option value="">None (top-level)</option>
                      {parentOptions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    {editing !== null && hasChildren(editing.id) && (
                      <span className="text-muted-foreground block text-xs font-normal">
                        Categories with sub-categories stay top-level.
                      </span>
                    )}
                  </label>
                  <fieldset className="space-y-1.5">
                    <legend className="text-sm font-medium">Icon</legend>
                    <div className="flex flex-wrap gap-1">
                      {CATEGORY_ICON_NAMES.map((name) => {
                        const Icon = categoryIcon(name);
                        const selected = form.icon === name;
                        return (
                          <button
                            key={name}
                            type="button"
                            title={name}
                            aria-label={name}
                            aria-pressed={selected}
                            className={cn(
                              "hover:bg-muted flex size-8 items-center justify-center rounded-md border",
                              selected ? "border-primary bg-muted" : "border-transparent",
                            )}
                            onClick={() => setForm({ ...form, icon: selected ? null : name })}
                          >
                            <Icon className="size-4" style={{ color: form.color ?? undefined }} />
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                  <div className="space-y-1.5">
                    <span className="text-sm font-medium">Colour</span>
                    <ColorField
                      value={form.color}
                      onChange={(color) => setForm({ ...form, color })}
                    />
                  </div>
                </>
              )}
              <div className="flex gap-2">
                <Button type="submit" disabled={saving}>
                  {mode.type === "merge" ? (
                    <GitMerge />
                  ) : mode.type === "edit" ? (
                    <Check />
                  ) : (
                    <Plus />
                  )}
                  {saving
                    ? "Saving…"
                    : mode.type === "merge"
                      ? "Merge"
                      : mode.type === "edit"
                        ? "Save changes"
                        : "Add category"}
                </Button>
                {(mode.type !== "create" || form.parentId !== null) && (
                  <Button type="button" variant="outline" onClick={() => reset()}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
