import { useId, useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import type { Tag } from "@/db/repositories/tags";
import { cn } from "@/lib/utils";
import { ColorDot } from "./components";

const normalise = (name: string) => name.trim().replace(/^#+/, "").trim();

/**
 * Multi-select for tag names. Unknown names are kept as-is so the caller can create them
 * on save (create-on-the-fly) unless `allowCreate` is false. Enter or comma adds the typed
 * tag; Backspace removes the last.
 */
export function TagPicker({
  value,
  onChange,
  tags,
  id,
  allowCreate = true,
  placeholder,
}: {
  value: string[];
  onChange: (names: string[]) => void;
  tags: Tag[];
  id?: string;
  allowCreate?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState("");
  const listId = useId();
  const chosen = new Set(value.map((name) => name.toLowerCase()));
  const byName = new Map(tags.map((tag) => [tag.name.toLowerCase(), tag]));

  function add(raw: string) {
    const name = normalise(raw);
    const existing = byName.get(name.toLowerCase());
    if (!allowCreate && !existing) return;
    setText("");
    if (!name || chosen.has(name.toLowerCase())) return;
    // Reuse the existing tag's spelling when the name matches case-insensitively.
    onChange([...value, existing?.name ?? name]);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if ((event.key === "Enter" || event.key === ",") && normalise(text)) {
      event.preventDefault();
      add(text);
    } else if (event.key === "Backspace" && !text && value.length) {
      onChange(value.slice(0, -1));
    }
  }

  return (
    <div
      className={cn(
        "bg-background focus-within:ring-ring/50 flex min-h-9 w-full flex-wrap items-center gap-1 rounded-md border px-2 py-1 focus-within:ring-2",
      )}
    >
      {value.map((name) => {
        const tag = byName.get(name.toLowerCase());
        return (
          <span
            key={name}
            className="bg-muted inline-flex items-center gap-1 rounded-full py-0.5 pr-1 pl-2 text-xs"
          >
            <ColorDot color={tag?.color ?? null} className="size-2" />#{name}
            {!tag && <span className="text-muted-foreground">(new)</span>}
            <button
              type="button"
              aria-label={`Remove #${name}`}
              className="hover:bg-background rounded-full p-0.5"
              onClick={() => onChange(value.filter((n) => n !== name))}
            >
              <X className="size-3" />
            </button>
          </span>
        );
      })}
      <input
        id={id}
        list={listId}
        autoComplete="off"
        placeholder={value.length ? "" : (placeholder ?? "Type a tag and press Enter")}
        className="min-w-32 flex-1 bg-transparent py-1 text-sm outline-none"
        value={text}
        onChange={(event) => {
          const picked =
            !(event.nativeEvent instanceof InputEvent) ||
            event.nativeEvent.inputType === "insertReplacementText";
          if (picked && byName.has(event.target.value.toLowerCase())) add(event.target.value);
          else setText(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => normalise(text) && add(text)}
      />
      <datalist id={listId}>
        {tags
          .filter((tag) => !chosen.has(tag.name.toLowerCase()))
          .map((tag) => (
            <option key={tag.id} value={tag.name} />
          ))}
      </datalist>
    </div>
  );
}
