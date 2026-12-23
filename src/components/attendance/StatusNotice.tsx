"use client";
import { useEffect } from "react";
import { Button } from "@/src/components/ui/button";
import { ApiFailure, failureMessage } from "@/src/lib/attendance-api";
import { useCountdown } from "@/src/lib/use-countdown";
import { cn } from "@/lib/utils";

type Props = {
  failure: ApiFailure;
  /** Kalimat sendiri untuk galat tertentu (mis. "not_on_list" di layar anak); selebihnya kalimat bawaan. */
  messages?: Partial<Record<ApiFailure["kind"], string>>;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
  testId?: string;
};

/**
 * Pesan galat satu bagian layar dengan tombol coba lagi. Untuk 429 tombolnya menunggu `Retry-After`
 * detik (hitung mundur), jadi orang tidak menekan berulang kali dan makin lama menunggu.
 */
export function StatusNotice({
  failure,
  messages,
  onRetry,
  retryLabel = "Coba lagi",
  className,
  testId = "status-notice",
}: Props) {
  const wait = useCountdown();

  useEffect(() => {
    if (failure.kind === "rate_limited") wait.start(failure.retryAfter);
    // wait.start stabil; hanya jawaban baru yang memulai hitung mundur baru.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failure]);

  const text = messages?.[failure.kind] ?? failureMessage(failure);
  const canRetry =
    onRetry !== undefined && failure.kind !== "link_invalid" && failure.kind !== "coordinator_only";

  return (
    <div
      role="alert"
      data-testid={testId}
      data-kind={failure.kind}
      className={cn(
        "flex flex-col gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-left text-sm text-red-700",
        className
      )}
    >
      <p>{failure.kind === "rate_limited" && wait.seconds > 0 ? `Terlalu banyak permintaan. Tunggu ${wait.seconds} detik, lalu coba lagi.` : text}</p>
      {canRetry && (
        <Button
          type="button"
          variant="outline"
          className="min-h-[44px] self-start"
          data-testid={`${testId}-retry`}
          onClick={onRetry}
          disabled={wait.seconds > 0}
        >
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
