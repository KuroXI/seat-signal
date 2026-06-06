export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center gap-1 px-6 py-10 text-center">
      <p className="font-semibold text-cafe-ink">{title}</p>
      {hint ? <p className="text-cafe-muted text-sm">{hint}</p> : null}
    </div>
  );
}
