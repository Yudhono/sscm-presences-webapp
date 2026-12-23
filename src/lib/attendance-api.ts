// Klien API presensi (repo Laravel, prefix /presensi-api). Bentuk permintaan dan jawaban mengikuti
// fixture di src/lib/attendance-fixtures, yang dicocokkan dengan tipe di bawah oleh attendance-contract.ts.
// Tidak ada yang diantrekan offline: setiap panggilan berhasil, atau mengembalikan alasan gagalnya.

export type AttendanceLocation = { name: string; slug: string };
export type LocationsResponse = { locations: AttendanceLocation[] };

export type VolunteerRequest = {
  location: string;
  attendance_date: string;
  name: string;
  contact: string;
  status: string;
  instance: string;
  faculty_or_organitation: string;
  participant_type: string;
  intention: string;
  intention_desc: string;
  website: string;
};
export type VolunteerResponse = { ok: true };

export type LinkKind = "children" | "board";
export type LinkContext = {
  kind: LinkKind;
  session: { id: number; date: string; location: AttendanceLocation };
  person_in_charge: { name: string } | null;
  expires_at: string;
};

export type ChildRow = {
  id: number;
  name: string;
  needs_review: boolean;
  present: boolean;
};
// Anak lokasi lain dijawab tanpa nama: namanya sudah dipegang klien dari hasil pencarian.
export type VisitorRow = { id: number; present: boolean };
export type ChildrenResponse = { children: ChildRow[] };
export type TickResponse = { child: ChildRow | VisitorRow };
export type SearchResult = {
  id: number;
  name: string;
  location: string;
  present: boolean;
};
export type SearchResponse = { results: SearchResult[] };
export type CreateChildRequest = { name: string };
export type CreateChildResponse = {
  child: ChildRow;
  existing: boolean;
  reactivated: boolean;
};

export type BoardMember = { id: number; name: string; present: boolean };
export type BoardResponse = { members: BoardMember[] };
export type CheckInResponse = { member: BoardMember };

export type ErrorBody =
  | { error: string }
  | { message: string; errors: Record<string, string[]> };

export type ApiFailure =
  | { kind: "not_configured" }
  | { kind: "link_invalid" }
  | { kind: "not_on_list" }
  | { kind: "coordinator_only" }
  | { kind: "validation"; message: string; errors: Record<string, string[]> }
  | { kind: "rate_limited"; retryAfter: number }
  | { kind: "network" }
  | { kind: "server"; status: number }
  | { kind: "aborted" };

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; failure: ApiFailure };

const BASE = (process.env.NEXT_PUBLIC_ATTENDANCE_API ?? "").replace(/\/+$/, "");

export const apiConfigured = BASE !== "";

const DEFAULT_RETRY_AFTER = 10;

function retryAfterSeconds(res: Response): number {
  const raw = Number(res.headers.get("Retry-After"));
  if (!Number.isFinite(raw) || raw < 1) return DEFAULT_RETRY_AFTER;
  return Math.min(Math.ceil(raw), 300);
}

async function readBody(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function errorCode(body: unknown): string | null {
  if (body && typeof body === "object" && "error" in body) {
    const value = (body as { error: unknown }).error;
    return typeof value === "string" ? value : null;
  }
  return null;
}

function toFailure(res: Response, body: unknown): ApiFailure {
  const code = errorCode(body);

  if (res.status === 429) {
    return { kind: "rate_limited", retryAfter: retryAfterSeconds(res) };
  }
  if (res.status === 404 && code === "link_invalid") {
    return { kind: "link_invalid" };
  }
  if (res.status === 404 && code === "not_on_list") {
    return { kind: "not_on_list" };
  }
  if (res.status === 409 && code === "coordinator_only") {
    return { kind: "coordinator_only" };
  }
  if (
    res.status === 422 &&
    body &&
    typeof body === "object" &&
    "errors" in body
  ) {
    const parsed = body as { message?: unknown; errors: unknown };
    return {
      kind: "validation",
      message: typeof parsed.message === "string" ? parsed.message : "",
      errors:
        parsed.errors && typeof parsed.errors === "object"
          ? (parsed.errors as Record<string, string[]>)
          : {},
    };
  }
  return { kind: "server", status: res.status };
}

type CallOptions = {
  token?: string;
  body?: unknown;
  signal?: AbortSignal;
};

async function call<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  options: CallOptions = {}
): Promise<ApiResult<T>> {
  if (!apiConfigured) {
    return { ok: false, failure: { kind: "not_configured" } };
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${BASE}/presensi-api${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
      credentials: "omit",
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) return { ok: false, failure: { kind: "aborted" } };
    void error;
    return { ok: false, failure: { kind: "network" } };
  }

  const body = await readBody(res);

  if (res.ok) {
    if (body === null) return { ok: false, failure: { kind: "server", status: res.status } };
    return { ok: true, status: res.status, data: body as T };
  }

  return { ok: false, failure: toFailure(res, body) };
}

const session = (id: number) => `/sessions/${id}`;

export const getLocations = (signal?: AbortSignal) =>
  call<LocationsResponse>("GET", "/locations", { signal });

export const postVolunteer = (body: VolunteerRequest) =>
  call<VolunteerResponse>("POST", "/volunteer", { body });

export const getLink = (token: string, signal?: AbortSignal) =>
  call<LinkContext>("GET", "/link", { token, signal });

export const getChildren = (token: string, sessionId: number) =>
  call<ChildrenResponse>("GET", `${session(sessionId)}/children`, { token });

export const searchChildren = (
  token: string,
  sessionId: number,
  query: string,
  signal?: AbortSignal
) =>
  call<SearchResponse>(
    "GET",
    `${session(sessionId)}/children/search?q=${encodeURIComponent(query)}`,
    { token, signal }
  );

export const tickChild = (token: string, sessionId: number, childId: number) =>
  call<TickResponse>("PUT", `${session(sessionId)}/children/${childId}`, { token });

export const untickChild = (token: string, sessionId: number, childId: number) =>
  call<TickResponse>("DELETE", `${session(sessionId)}/children/${childId}`, { token });

export const createChild = (token: string, sessionId: number, name: string) =>
  call<CreateChildResponse>("POST", `${session(sessionId)}/children`, {
    token,
    body: { name } satisfies CreateChildRequest,
  });

export const getBoard = (token: string, sessionId: number) =>
  call<BoardResponse>("GET", `${session(sessionId)}/board`, { token });

export const checkInMember = (token: string, sessionId: number, userId: number) =>
  call<CheckInResponse>("PUT", `${session(sessionId)}/board/${userId}`, { token });

/** Kalimat untuk pengguna; "not_on_list" dan "coordinator_only" diberi kalimat khusus oleh layarnya. */
export function failureMessage(failure: ApiFailure): string {
  switch (failure.kind) {
    case "not_configured":
      return "Alamat server presensi belum diatur. Hubungi tim pengembang.";
    case "link_invalid":
      return "Tautan ini sudah tidak berlaku. Minta tautan baru kepada koordinator.";
    case "not_on_list":
      return "Nama itu tidak ada di daftar.";
    case "coordinator_only":
      return "Sudah ditandai oleh koordinator. Minta koordinator mengubahnya.";
    case "validation":
      return failure.message || "Isian belum benar.";
    case "rate_limited":
      return `Terlalu banyak permintaan. Coba lagi dalam ${failure.retryAfter} detik.`;
    case "network":
      return "Tidak bisa terhubung ke server. Periksa sambungan internet, lalu coba lagi.";
    case "server":
      return "Server sedang bermasalah. Coba lagi sebentar lagi.";
    case "aborted":
      return "";
  }
}
