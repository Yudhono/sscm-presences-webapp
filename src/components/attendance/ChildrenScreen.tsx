"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { Button } from "@/src/components/ui/button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import { StatusNotice } from "@/src/components/attendance/StatusNotice";
import {
  ApiFailure,
  ChildRow,
  SearchResult,
  VisitorRow,
  createChild,
  getChildren,
  searchChildren,
  tickChild,
  untickChild,
} from "@/src/lib/attendance-api";
import { byName } from "@/src/lib/format";

type Props = {
  token: string;
  sessionId: number;
  /** Dipanggil begitu server menjawab "tautan tidak berlaku" untuk panggilan apa pun. */
  onLinkInvalid: () => void;
};

type Item = {
  id: number;
  name: string;
  needsReview: boolean;
  present: boolean;
  /** Nama lokasi asal, hanya untuk anak lokasi lain yang baru dicentang dari hasil pencarian. */
  from?: string;
};

type RowState = { pending: boolean; failure?: ApiFailure; retry?: () => void };
type Target = { id: number; name: string; needsReview?: boolean; from?: string };

const MIN_SEARCH = 3;
const MAX_NAME = 100;

const keepPending = (state: Record<number, RowState>): Record<number, RowState> =>
  Object.fromEntries(Object.entries(state).filter(([, row]) => row.pending));

const toItem = (row: ChildRow): Item => ({
  id: row.id,
  name: row.name,
  needsReview: row.needs_review,
  present: row.present,
});

// Kalimat khusus layar anak untuk "not_on_list": bedanya dengan "tautan tidak berlaku" harus jelas.
const NOT_ON_LIST_ROW =
  "Nama ini tidak ada di daftar (mungkin sudah dinonaktifkan atau digabung). Muat ulang daftar.";
const NOT_ON_LIST_SEARCH =
  "Nama ini belum bisa dicentang. Cari lagi namanya, lalu centang dari hasil pencarian.";

export function ChildrenScreen({ token, sessionId, onLinkInvalid }: Props) {
  const [items, setItems] = useState<Item[]>([]);
  const [load, setLoad] = useState<
    { status: "loading" } | { status: "ready" } | { status: "error"; failure: ApiFailure }
  >({ status: "loading" });
  const [rowState, setRowState] = useState<Record<number, RowState>>({});

  const [query, setQuery] = useState("");
  const [searchNonce, setSearchNonce] = useState(0);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [search, setSearch] = useState<
    { status: "idle" } | { status: "loading" } | { status: "done" } | { status: "error"; failure: ApiFailure }
  >({ status: "idle" });

  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addFailure, setAddFailure] = useState<ApiFailure | null>(null);
  const [addInfo, setAddInfo] = useState<string | null>(null);

  const loadRoster = useCallback(async () => {
    setLoad({ status: "loading" });
    const result = await getChildren(token, sessionId);
    if (!result.ok) {
      if (result.failure.kind === "link_invalid") return onLinkInvalid();
      return setLoad({ status: "error", failure: result.failure });
    }
    setItems(result.data.children.map(toItem).sort(byName));
    // Baris yang permintaannya masih berjalan tetap terkunci; hanya galat lama yang dibuang.
    setRowState((state) => keepPending(state));
    setLoad({ status: "ready" });
  }, [token, sessionId, onLinkInvalid]);

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  const upsert = (item: Item) =>
    setItems((list) => [...list.filter((existing) => existing.id !== item.id), item].sort(byName));

  const applyAnswer = (target: Target, child: ChildRow | VisitorRow) => {
    if ("name" in child) {
      upsert({ ...toItem(child), from: target.from });
      return;
    }
    // Anak lokasi lain dijawab hanya id dan hadir; namanya dipegang dari hasil pencarian atau daftar.
    if (!child.present) {
      setItems((list) => list.filter((existing) => existing.id !== child.id));
      return;
    }
    upsert({
      id: child.id,
      name: target.name,
      needsReview: target.needsReview ?? false,
      present: true,
      from: target.from,
    });
  };

  const act = useCallback(
    async (target: Target, desired: boolean) => {
      setRowState((state) => ({ ...state, [target.id]: { pending: true } }));
      const result = desired
        ? await tickChild(token, sessionId, target.id)
        : await untickChild(token, sessionId, target.id);

      if (!result.ok) {
        if (result.failure.kind === "link_invalid") return onLinkInvalid();
        setRowState((state) => ({
          ...state,
          [target.id]: { pending: false, failure: result.failure, retry: () => act(target, desired) },
        }));
        return;
      }

      setRowState((state) => {
        const { [target.id]: _done, ...rest } = state;
        void _done;
        return rest;
      });
      applyAnswer(target, result.data.child);
      setResults((list) =>
        list.map((found) => (found.id === target.id ? { ...found, present: result.data.child.present } : found))
      );
    },
    // applyAnswer hanya memakai setter state, jadi tidak perlu masuk daftar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token, sessionId, onLinkInvalid]
  );

  // Pencarian anak lokasi lain: minimal tiga huruf, ditunda sebentar supaya tidak menembak per ketukan.
  useEffect(() => {
    const text = query.trim();
    if (text.length < MIN_SEARCH) {
      setResults([]);
      setSearch({ status: "idle" });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearch({ status: "loading" });
      const result = await searchChildren(token, sessionId, text, controller.signal);
      if (controller.signal.aborted) return;
      if (!result.ok) {
        if (result.failure.kind === "link_invalid") return onLinkInvalid();
        return setSearch({ status: "error", failure: result.failure });
      }
      setResults(result.data.results);
      setSearch({ status: "done" });
    }, 400);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, token, sessionId, searchNonce, onLinkInvalid]);

  const addChild = async (event: FormEvent) => {
    event.preventDefault();
    const name = newName.trim().replace(/\s+/g, " ");
    setAddInfo(null);
    setAddFailure(null);

    if (name.length < 2) return setAddError("Isi nama adik, minimal dua huruf.");
    if (name.length > MAX_NAME) return setAddError(`Nama paling banyak ${MAX_NAME} huruf.`);
    setAddError(null);

    setAdding(true);
    const result = await createChild(token, sessionId, name);
    setAdding(false);

    if (!result.ok) {
      const failure = result.failure;
      if (failure.kind === "link_invalid") return onLinkInvalid();
      if (failure.kind === "validation") {
        return setAddError((failure.errors.name ?? [failure.message]).join(" "));
      }
      return setAddFailure(failure);
    }

    const { child, existing, reactivated } = result.data;
    upsert(toItem(child));
    setNewName("");
    setAddInfo(
      !existing
        ? `${child.name} ditambahkan dan dicentang hadir. Admin akan meninjau namanya.`
        : reactivated
          ? `${child.name} pernah terdaftar. Sudah dicentang hadir dan ditandai untuk ditinjau.`
          : child.present
            ? `${child.name} sudah ada di daftar dan sudah hadir.`
            : `${child.name} sudah ada di daftar. Centang namanya di bawah kalau hadir.`
    );
  };

  const present = items.filter((item) => item.present).length;

  return (
    <div className="flex flex-col gap-5" data-testid="children-screen">
      <section aria-labelledby="roster-title" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 id="roster-title" className="text-base font-semibold">
            Daftar adik
          </h2>
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={loadRoster}
            disabled={load.status === "loading"}
            data-testid="roster-reload"
          >
            Muat ulang
          </Button>
        </div>

        {load.status === "loading" && <p className="text-sm text-muted-foreground">Memuat daftar...</p>}
        {load.status === "error" && (
          <StatusNotice failure={load.failure} onRetry={loadRoster} retryLabel="Muat ulang daftar" testId="roster-error" />
        )}
        {load.status === "ready" && (
          <p className="text-sm text-muted-foreground" data-testid="roster-count">
            Hadir {present} dari {items.length} adik
          </p>
        )}
        {load.status === "ready" && items.length === 0 && (
          <p className="text-sm text-muted-foreground">Belum ada adik di daftar lokasi ini. Tambahkan di bawah.</p>
        )}

        <ul className="flex flex-col gap-2" data-testid="roster">
          {items.map((item) => {
            const state = rowState[item.id];
            return (
              <li
                key={item.id}
                data-testid={`child-${item.id}`}
                data-present={item.present}
                className="flex flex-col gap-1 rounded-md border bg-background p-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words font-medium">{item.name}</p>
                    {item.needsReview && <p className="text-xs text-amber-700">Perlu ditinjau admin</p>}
                    {item.from && <p className="text-xs text-muted-foreground">Dari {item.from}</p>}
                  </div>
                  <Button
                    type="button"
                    variant={item.present ? "default" : "outline"}
                    className="min-h-[44px] min-w-[88px]"
                    aria-pressed={item.present}
                    aria-label={`${item.name}: ${item.present ? "hadir, ketuk untuk membatalkan" : "belum hadir, ketuk untuk mencentang"}`}
                    disabled={state?.pending}
                    onClick={() => act(item, !item.present)}
                    data-testid={`child-toggle-${item.id}`}
                  >
                    {state?.pending ? "..." : item.present ? "Hadir ✓" : "Centang"}
                  </Button>
                </div>
                {state?.failure && (
                  <StatusNotice
                    failure={state.failure}
                    messages={{ not_on_list: NOT_ON_LIST_ROW }}
                    onRetry={state.failure.kind === "not_on_list" ? loadRoster : state.retry}
                    retryLabel={state.failure.kind === "not_on_list" ? "Muat ulang daftar" : "Coba lagi"}
                    testId={`child-error-${item.id}`}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="search-title" className="flex flex-col gap-2">
        <h2 id="search-title" className="text-base font-semibold">
          Adik dari lokasi lain
        </h2>
        <Label htmlFor="child-search">Cari nama (minimal {MIN_SEARCH} huruf)</Label>
        <Input
          id="child-search"
          data-testid="child-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
        />
        {query.trim().length > 0 && query.trim().length < MIN_SEARCH && (
          <p className="text-sm text-muted-foreground">Ketik minimal {MIN_SEARCH} huruf.</p>
        )}
        {search.status === "loading" && <p className="text-sm text-muted-foreground">Mencari...</p>}
        {search.status === "error" && (
          <StatusNotice
            failure={search.failure}
            onRetry={() => setSearchNonce((value) => value + 1)}
            retryLabel="Cari lagi"
            testId="search-error"
          />
        )}
        {search.status === "done" && results.length === 0 && (
          <p className="text-sm text-muted-foreground" data-testid="search-empty">
            Tidak ada nama yang cocok di lokasi lain.
          </p>
        )}
        <ul className="flex flex-col gap-2" data-testid="search-results">
          {results.map((found) => {
            const state = rowState[found.id];
            return (
              <li
                key={found.id}
                data-testid={`result-${found.id}`}
                className="flex flex-col gap-1 rounded-md border bg-background p-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words font-medium">{found.name}</p>
                    <p className="text-xs text-muted-foreground">{found.location}</p>
                  </div>
                  <Button
                    type="button"
                    variant={found.present ? "default" : "outline"}
                    className="min-h-[44px] min-w-[88px]"
                    aria-pressed={found.present}
                    aria-label={`${found.name} dari ${found.location}: ${found.present ? "hadir, ketuk untuk membatalkan" : "belum hadir, ketuk untuk mencentang"}`}
                    disabled={state?.pending}
                    onClick={() => act({ id: found.id, name: found.name, from: found.location }, !found.present)}
                    data-testid={`result-toggle-${found.id}`}
                  >
                    {state?.pending ? "..." : found.present ? "Hadir ✓" : "Centang"}
                  </Button>
                </div>
                {state?.failure && (
                  <StatusNotice
                    failure={state.failure}
                    messages={{ not_on_list: NOT_ON_LIST_SEARCH }}
                    onRetry={
                      state.failure.kind === "not_on_list"
                        ? () => setSearchNonce((value) => value + 1)
                        : state.retry
                    }
                    retryLabel={state.failure.kind === "not_on_list" ? "Cari lagi" : "Coba lagi"}
                    testId={`result-error-${found.id}`}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="add-title" className="flex flex-col gap-2">
        <h2 id="add-title" className="text-base font-semibold">
          Adik baru datang pertama kali
        </h2>
        <form onSubmit={addChild} className="flex flex-col gap-2" noValidate>
          <Label htmlFor="new-child">Nama adik</Label>
          <Input
            id="new-child"
            data-testid="new-child"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            autoComplete="off"
            maxLength={MAX_NAME + 20}
          />
          {addError && (
            <p role="alert" data-testid="new-child-error" className="text-left text-sm text-red-500">
              {addError}
            </p>
          )}
          {addFailure && (
            <StatusNotice
              failure={addFailure}
              onRetry={() => addChild({ preventDefault() {} } as FormEvent)}
              testId="new-child-failure"
            />
          )}
          {addInfo && (
            <p role="status" data-testid="new-child-info" className="text-left text-sm text-green-700">
              {addInfo}
            </p>
          )}
          <Button type="submit" className="min-h-[44px]" disabled={adding} data-testid="new-child-submit">
            {adding ? "Menyimpan..." : "Tambah dan centang hadir"}
          </Button>
        </form>
      </section>
    </div>
  );
}
