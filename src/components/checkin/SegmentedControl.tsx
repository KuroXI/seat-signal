"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <p className="mb-1 text-cafe-muted text-xs uppercase tracking-wide">
        {label}
      </p>
      <ToggleGroup
        type="single"
        value={value}
        // A value must always be selected: ignore the empty string Radix emits
        // when the active item is toggled off.
        onValueChange={(next: string) => {
          if (next) onChange(next as T);
        }}
        spacing={0}
        className="flex w-full rounded-lg bg-cafe-chip p-0.5"
      >
        {options.map((o) => (
          <ToggleGroupItem
            key={o.value}
            value={o.value}
            className="flex-1 rounded-md px-2 py-1.5 text-sm text-cafe-muted hover:bg-transparent hover:text-cafe-ink data-[state=on]:bg-cafe-primary data-[state=on]:font-semibold data-[state=on]:text-cafe-surface"
          >
            {o.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
