"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/src/components/ui/button";
import { StatusNotice } from "@/src/components/attendance/StatusNotice";
import { ApiFailure, BoardMember, checkInMember, getBoard } from "@/src/lib/attendance-api";
import { byName } from "@/src/lib/format";

type Props = {
  token: string;
  sessionId: number;
  onLinkInvalid: () => void;
};

type RowState = { pending: boolean; failure?: ApiFailure };

// "Sudah ditandai": izin atau tidak hadir yang ditetapkan koordinator tidak bisa diubah dari tautan pengurus.
const COORDINATOR_ONLY =
  "Namamu sudah ditandai oleh koordinator (izin atau tidak hadir). Minta koordinator mengubahnya.";
const NOT_ON_LIST = "Nama ini tidak ada di daftar pengurus. Muat ulang daftar.";

export function BoardScreen({ token, sessionId, onLinkInvalid }: Props) {
  const [members, setMembers] = useState<BoardMember[]>([]);
  const [load, setLoad] = useState<
    { status: "loading" } | { status: "ready" } | { status: "error"; failure: ApiFailure }
  >({ status: "loading" });
  const [rowState, setRowState] = useState<Record<number, RowState>>({});

  const loadBoard = useCallback(async () => {
    setLoad({ status: "loading" });
    const result = await getBoard(token, sessionId);
    if (!result.ok) {
      if (result.failure.kind === "link_invalid") return onLinkInvalid();
      return setLoad({ status: "error", failure: result.failure });
    }
    setMembers([...result.data.members].sort(byName));
    // Baris yang permintaannya masih berjalan tetap terkunci; hanya galat lama yang dibuang.
    setRowState((state) =>
      Object.fromEntries(Object.entries(state).filter(([, row]) => row.pending))
    );
    setLoad({ status: "ready" });
  }, [token, sessionId, onLinkInvalid]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  const checkIn = useCallback(
    async (member: BoardMember) => {
      setRowState((state) => ({ ...state, [member.id]: { pending: true } }));
      const result = await checkInMember(token, sessionId, member.id);

      if (!result.ok) {
        if (result.failure.kind === "link_invalid") return onLinkInvalid();
        setRowState((state) => ({ ...state, [member.id]: { pending: false, failure: result.failure } }));
        return;
      }

      setRowState((state) => {
        const { [member.id]: _done, ...rest } = state;
        void _done;
        return rest;
      });
      setMembers((list) =>
        list.map((existing) => (existing.id === member.id ? { ...existing, present: result.data.member.present } : existing))
      );
    },
    [token, sessionId, onLinkInvalid]
  );

  const present = members.filter((member) => member.present).length;

  return (
    <div className="flex flex-col gap-3" data-testid="board-screen">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Pengurus</h2>
        <Button
          type="button"
          variant="outline"
          className="min-h-[44px]"
          onClick={loadBoard}
          disabled={load.status === "loading"}
          data-testid="board-reload"
        >
          Muat ulang
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">Ketuk namamu, lalu tekan &quot;Saya hadir&quot;.</p>

      {load.status === "loading" && <p className="text-sm text-muted-foreground">Memuat daftar...</p>}
      {load.status === "error" && (
        <StatusNotice failure={load.failure} onRetry={loadBoard} retryLabel="Muat ulang daftar" testId="board-error" />
      )}
      {load.status === "ready" && (
        <p className="text-sm text-muted-foreground" data-testid="board-count">
          Hadir {present} dari {members.length} pengurus
        </p>
      )}
      {load.status === "ready" && members.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada pengurus di daftar.</p>
      )}

      <ul className="flex flex-col gap-2" data-testid="board">
        {members.map((member) => {
          const state = rowState[member.id];
          return (
            <li
              key={member.id}
              data-testid={`member-${member.id}`}
              data-present={member.present}
              className="flex flex-col gap-1 rounded-md border bg-background p-2"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 break-words font-medium">{member.name}</p>
                <Button
                  type="button"
                  variant={member.present ? "default" : "outline"}
                  className="min-h-[44px] min-w-[104px]"
                  disabled={member.present || state?.pending}
                  onClick={() => checkIn(member)}
                  aria-label={member.present ? `${member.name}: sudah hadir` : `Saya hadir sebagai ${member.name}`}
                  data-testid={`member-check-${member.id}`}
                >
                  {state?.pending ? "..." : member.present ? "Hadir ✓" : "Saya hadir"}
                </Button>
              </div>
              {state?.failure && (
                <StatusNotice
                  failure={state.failure}
                  messages={{ coordinator_only: COORDINATOR_ONLY, not_on_list: NOT_ON_LIST }}
                  onRetry={state.failure.kind === "not_on_list" ? loadBoard : () => checkIn(member)}
                  retryLabel={state.failure.kind === "not_on_list" ? "Muat ulang daftar" : "Coba lagi"}
                  testId={`member-error-${member.id}`}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
