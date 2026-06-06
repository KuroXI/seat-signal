export function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="mx-4 my-2 rounded-lg border border-cafe-terracotta/40 bg-cafe-terracotta/10 px-3 py-2 text-cafe-terracotta text-sm">
      {message}
    </div>
  );
}
