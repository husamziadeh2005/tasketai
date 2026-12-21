"use client";

import { Check } from "lucide-react";
import { COLOR_CLASSES, COLOR_OPTIONS, ICONS, ICON_OPTIONS } from "@/components/shared/visual";
import { cn } from "@/lib/utils";
import type { ColorToken } from "@/types/database";

export function ColorPicker({ value, onChange, label = "Colour" }: { value: ColorToken; onChange: (c: ColorToken) => void; label?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {COLOR_OPTIONS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          title={c}
          onClick={() => onChange(c)}
          className={cn(
            "flex size-7 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            COLOR_CLASSES[c].dot,
            value === c && "ring-2 ring-foreground/70",
          )}
        >
          {value === c ? <Check className="size-3.5" aria-hidden /> : null}
        </button>
      ))}
    </div>
  );
}

export function IconPicker({
  value,
  onChange,
  color,
  label = "Icon",
}: {
  value: string;
  onChange: (icon: string) => void;
  color: ColorToken;
  label?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
      {ICON_OPTIONS.map((name) => {
        const Icon = ICONS[name];
        const selected = value === name;
        return (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={name.replace(/-/g, " ")}
            title={name.replace(/-/g, " ")}
            onClick={() => onChange(name)}
            className={cn(
              "flex size-8 items-center justify-center rounded-lg border border-transparent text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
              selected && cn("border-current", COLOR_CLASSES[color].soft, COLOR_CLASSES[color].text),
            )}
          >
            <Icon className="size-4" aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
