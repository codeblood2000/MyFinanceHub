import { useSearchParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import { CategoryManager } from "./CategoryManager";
import { fillHeightClass } from "./formStyles";
import { TagManager } from "./TagManager";

const TABS = [
  { id: "categories", label: "Categories" },
  { id: "tags", label: "Tags" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function CategoriesPage() {
  // Keep the tab in the URL so it survives navigating away and back.
  const [params, setParams] = useSearchParams();
  const tab: TabId = params.get("tab") === "tags" ? "tags" : "categories";

  return (
    <div className={cn("space-y-6", fillHeightClass)}>
      <div>
        <h1 className="text-2xl font-semibold">Categories & Tags</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Organise transactions with a two-level category tree and free-form tags.
        </p>
      </div>
      <div className="bg-muted inline-flex rounded-lg p-1" role="tablist" aria-label="Manage">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            className={cn(
              "rounded-md px-4 py-1.5 text-sm transition-colors",
              tab === id ? "bg-background font-medium shadow-sm" : "text-muted-foreground",
            )}
            onClick={() => setParams(id === "categories" ? {} : { tab: id }, { replace: true })}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className={fillHeightClass}
      >
        {tab === "categories" ? <CategoryManager /> : <TagManager />}
      </div>
    </div>
  );
}
