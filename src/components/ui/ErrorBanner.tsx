import { Alert, AlertDescription } from "@/components/ui/alert";

export function ErrorBanner({ message }: { message: string }) {
  return (
    <Alert
      variant="destructive"
      className="mx-4 my-2 border-cafe-terracotta/40 bg-cafe-terracotta/10"
    >
      <AlertDescription className="text-cafe-terracotta">
        {message}
      </AlertDescription>
    </Alert>
  );
}
