import { CategoryManager } from "./CategoryManager";
import { TagManager } from "./TagManager";

export function CategoriesPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Categories & Tags</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Organise transactions with a two-level category tree and free-form tags.
        </p>
      </div>
      <CategoryManager />
      <TagManager />
    </div>
  );
}
