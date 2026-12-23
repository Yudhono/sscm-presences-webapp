import { cn } from "@/lib/utils";

/** Pesan galat sebuah field: dari aturan di klien maupun dari jawaban 422 server (type "server"). */
export function FieldError({
  error,
  className,
}: {
  error?: { message?: string };
  className?: string;
}) {
  if (!error?.message) return null;

  return (
    <p
      role="alert"
      className={cn("text-left text-red-500 font-normal text-sm", className)}
    >
      {error.message}
    </p>
  );
}
