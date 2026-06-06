"use client";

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
      <div className="flex rounded-lg bg-cafe-chip p-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={value === o.value}
            className={`flex-1 rounded-md px-2 py-1.5 text-sm transition-colors ${
              value === o.value
                ? "bg-cafe-primary font-semibold text-cafe-surface"
                : "text-cafe-muted"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
