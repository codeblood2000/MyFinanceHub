import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, GitMerge, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import {
  createTag,
  deleteTag,
  listTags,
  mergeTags,
  updateTag,
  type Tag,
} from "@/db/repositories/tags";
import { cn } from "@/lib/utils";
import { ColorDot, ColorField, ErrorAlert, IconAction } from "./components";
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

type Mode = { type: "create" } | { type: "edit"; tag: Tag } | { type: "merge"; tag: Tag };

const usage = (count: number) => `${count} transaction${count === 1 ? "" : "s"}`;

export function TagManager() {
  const [tags, setTags] = useState<Tag[]>([]);
  const [filter, setFilter] = useState("");
  const [mode, setMode] = useState<Mode>({ type: "create" });
  const [name, setName] = useState("");
  const [color, setColor] = useState<string | null>(null);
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
    setTags(await listTags(db));
  }

  useEffect(() => {
    getDb()
      .then(listTags)
      .then(setTags)
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  const visibleTags = tags.filter((tag) =>
    tag.name.toLowerCase().includes(filter.trim().replace(/^#/, "").toLowerCase()),
  );
  const selectedId = mode.type === "create" ? null : mode.tag.id;

  function reset() {
    setMode({ type: "create" });
    setName("");
    setColor(null);
    setMergeTargetId(null);
    setError(null);
  }

  function startEdit(tag: Tag) {
    setMode({ type: "edit", tag });
    setName(tag.name);
    setColor(tag.color);
    setError(null);
    focusSoon(nameRef);
  }

  function startMerge(tag: Tag) {
    setMode({ type: "merge", tag });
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
        const target = tags.find((t) => t.id === mergeTargetId);
        if (!target) throw new Error("Choose a tag to merge into");
        const prompt = `Merge #${mode.tag.name} into #${target.name}? Its ${usage(mode.tag.usageCount)} will be tagged #${target.name} and #${mode.tag.name} is deleted.`;
        if (!window.confirm(prompt)) return;
        await mergeTags(db, mode.tag.id, target.id);
      } else if (mode.type === "edit") {
        await updateTag(db, mode.tag.id, { name, color });
      } else {
        await createTag(db, { name, color });
      }
      reset();
      await refresh();
    });
  }

  function remove(tag: Tag) {
    const detail = tag.usageCount ? ` It will be removed from ${usage(tag.usageCount)}.` : "";
    if (!window.confirm(`Delete #${tag.name}?${detail}`)) return;
    void run(async () => {
      const db = await getDb();
      await deleteTag(db, tag.id);
      if (selectedId === tag.id) reset();
      await refresh();
    });
  }

  return (
    <section className={cn("space-y-4", fillHeightClass)}>
      <ErrorAlert message={error} />
      <div className={formListGridClass}>
        <Card className={listCardClass}>
          <CardHeader>
            <input
              type="search"
              aria-label="Filter tags"
              placeholder="Filter tags…"
              className={cn(fieldClass, "max-w-xs")}
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </CardHeader>
          <CardContent className={listBodyClass}>
            {loading ? (
              <p className="text-muted-foreground py-6 text-center">Loading tags…</p>
            ) : visibleTags.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center">
                {tags.length === 0 ? "No tags yet." : "No tags match the filter."}
              </p>
            ) : (
              <ul className="space-y-0.5">
                {visibleTags.map((tag) => (
                  <li
                    key={tag.id}
                    className={cn(
                      "hover:bg-muted/50 flex items-center gap-2 rounded-md py-1.5 pr-1 pl-2",
                      selectedId === tag.id && "bg-muted",
                    )}
                  >
                    <ColorDot color={tag.color} />
                    <span className="min-w-0 flex-1 truncate font-medium">#{tag.name}</span>
                    <span className="text-muted-foreground text-xs">{usage(tag.usageCount)}</span>
                    <IconAction label={`Edit #${tag.name}`} onClick={() => startEdit(tag)}>
                      <Pencil />
                    </IconAction>
                    <IconAction
                      label={`Merge #${tag.name} into…`}
                      disabled={tags.length < 2}
                      onClick={() => startMerge(tag)}
                    >
                      <GitMerge />
                    </IconAction>
                    <IconAction label={`Delete #${tag.name}`} onClick={() => remove(tag)}>
                      <Trash2 />
                    </IconAction>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className={formCardClass}>
          <CardHeader>
            <CardTitle>
              {mode.type === "merge"
                ? `Merge #${mode.tag.name}`
                : mode.type === "edit"
                  ? "Edit tag"
                  : "Add tag"}
            </CardTitle>
            {mode.type === "merge" && (
              <CardDescription>
                Every transaction tagged #{mode.tag.name} gets the chosen tag instead, then #
                {mode.tag.name} is deleted.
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
                    <option value="">Choose a tag…</option>
                    {tags
                      .filter((t) => t.id !== mode.tag.id)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          #{t.name}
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
                      maxLength={50}
                      autoComplete="off"
                      placeholder="e.g. vacation"
                      className={fieldClass}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </label>
                  <div className="space-y-1.5">
                    <span className="text-sm font-medium">Colour</span>
                    <ColorField value={color} onChange={setColor} />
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
                        : "Add tag"}
                </Button>
                {mode.type !== "create" && (
                  <Button type="button" variant="outline" onClick={reset}>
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
