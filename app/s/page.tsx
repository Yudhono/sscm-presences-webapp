"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { BoardScreen } from "@/src/components/attendance/BoardScreen";
import { ChildrenScreen } from "@/src/components/attendance/ChildrenScreen";
import { StatusNotice } from "@/src/components/attendance/StatusNotice";
import { Button } from "@/src/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/src/components/ui/card";
import { ApiFailure, LinkContext, getLink } from "@/src/lib/attendance-api";
import { formatDate, formatTime } from "@/src/lib/format";

// Token sesi: 32 byte base64url, 43 karakter (design.md, keputusan 2).
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

type View =
  | { phase: "reading" }
  | { phase: "no_token" }
  | { phase: "loading" }
  | { phase: "error"; failure: ApiFailure }
  | { phase: "ready"; context: LinkContext };

function tokenFromHash(): string | null {
  const value = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("t");
  return value !== null && TOKEN_PATTERN.test(value) ? value : null;
}

const INVALID_TEXT =
  "Tautan ini sudah tidak berlaku. Mungkin sesinya sudah ditutup, tautannya diganti, atau waktunya habis. Minta tautan baru kepada koordinator.";

export default function SessionPage() {
  const [token, setToken] = useState<string | null>(null);
  const [view, setView] = useState<View>({ phase: "reading" });
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    const read = () => {
      const found = tokenFromHash();
      setToken(found);
      setInvalid(false);
      setView(found === null ? { phase: "no_token" } : { phase: "loading" });
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  // Satu permintaan tautan yang berlaku: yang baru membatalkan yang lama, supaya jawaban lama tidak
  // menimpa layar token yang baru (alamat berubah saat permintaan berjalan).
  const linkRequest = useRef<AbortController | null>(null);

  const loadLink = useCallback(async () => {
    linkRequest.current?.abort();
    if (token === null) return;
    const controller = new AbortController();
    linkRequest.current = controller;
    setView({ phase: "loading" });
    const result = await getLink(token, controller.signal);
    if (controller.signal.aborted) return;
    if (result.ok) return setView({ phase: "ready", context: result.data });
    if (result.failure.kind === "link_invalid") return setInvalid(true);
    setView({ phase: "error", failure: result.failure });
  }, [token]);

  useEffect(() => {
    loadLink();
    return () => linkRequest.current?.abort();
  }, [loadLink]);

  const onLinkInvalid = useCallback(() => setInvalid(true), []);

  return (
    <main className="flex min-h-screen w-[100%] min-w-[375px] flex-col items-center justify-start gap-4 bg-gradient-to-r from-sky-400 to-blue-500 px-5 pb-5 pt-10 sm:w-[500px]">
      <Card className="w-full">
        <CardHeader>
          <CardTitle>Save Street Child Malang</CardTitle>
          <CardDescription>Presensi kegiatan</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {(view.phase === "reading" || view.phase === "loading") && !invalid && (
            <p className="text-sm text-muted-foreground" data-testid="link-loading">
              Membuka tautan...
            </p>
          )}

          {view.phase === "no_token" && (
            <p role="alert" data-testid="link-missing" className="text-sm text-red-600">
              Alamat ini belum lengkap. Buka tautan presensi lengkap dari koordinator, atau pindai kode QR-nya.
            </p>
          )}

          {invalid && (
            <div
              role="alert"
              data-testid="link-invalid"
              className="flex flex-col gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700"
            >
              <p className="font-semibold">Tautan tidak berlaku</p>
              <p>{INVALID_TEXT}</p>
            </div>
          )}

          {!invalid && view.phase === "error" && (
            <StatusNotice failure={view.failure} onRetry={loadLink} retryLabel="Coba lagi" testId="link-error" />
          )}

          {!invalid && view.phase === "ready" && token !== null && (
            <>
              <div className="flex flex-col gap-1 text-sm" data-testid="link-context">
                <p className="text-base font-semibold" data-testid="context-location">
                  {view.context.session.location.name}
                </p>
                <p data-testid="context-date">{formatDate(view.context.session.date)}</p>
                {view.context.person_in_charge && (
                  <p data-testid="context-pic">Penanggung jawab: {view.context.person_in_charge.name}</p>
                )}
                <p className="text-muted-foreground">Tautan berlaku sampai pukul {formatTime(view.context.expires_at)} WIB</p>
              </div>

              {view.context.kind === "children" ? (
                <ChildrenScreen token={token} sessionId={view.context.session.id} onLinkInvalid={onLinkInvalid} />
              ) : (
                <BoardScreen token={token} sessionId={view.context.session.id} onLinkInvalid={onLinkInvalid} />
              )}
            </>
          )}

          {invalid && (
            <Button type="button" variant="outline" className="min-h-[44px]" onClick={() => window.location.reload()}>
              Muat ulang halaman
            </Button>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
