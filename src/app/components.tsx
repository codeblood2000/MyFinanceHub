import { createElement, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { categoryIcon } from "./categoryIcons";

export function IconAction({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function ErrorAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      className="text-destructive border-destructive/30 rounded-md border px-3 py-2 text-sm"
      role="alert"
    >
      {message}
    </p>
  );
}

export function ColorDot({ color, className }: { color: string | null; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-3 shrink-0 rounded-full border", className)}
      style={{ backgroundColor: color ?? "transparent" }}
    />
  );
}

export function CategoryIcon({
  icon,
  color,
  className,
}: {
  icon: string | null;
  color: string | null;
  className?: string;
}) {
  return createElement(categoryIcon(icon), {
    "aria-hidden": true,
    className: cn("size-4 shrink-0", className),
    style: { color: color ?? undefined },
  });
}

/** Colour picker that also allows "no colour". */
export function ColorField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (color: string | null) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label="Colour"
        className="h-9 w-14 cursor-pointer rounded-md border bg-transparent p-1"
        value={value ?? "#9ca3af"}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className="text-muted-foreground text-sm">{value ?? "No colour"}</span>
      {value && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Clear colour"
          onClick={() => onChange(null)}
        >
          <X />
        </Button>
      )}
    </div>
  );
}
