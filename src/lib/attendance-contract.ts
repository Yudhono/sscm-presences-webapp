// Pemeriksaan waktu-kompilasi: setiap contoh jawaban di src/lib/attendance-fixtures harus cocok dengan tipe
// yang dipakai klien (attendance-api.ts), dan setiap contoh permintaan dengan tipe permintaannya. Mengganti
// nama field di fixture, atau di tipe, menggagalkan `yarn build`. Berkas ini tidak punya efek saat berjalan.
import type {
  AttendanceLocation,
  BoardMember,
  BoardResponse,
  CheckInResponse,
  ChildRow,
  ChildrenResponse,
  CreateChildRequest,
  CreateChildResponse,
  ErrorBody,
  LinkContext,
  LocationsResponse,
  SearchResponse,
  SearchResult,
  TickResponse,
  VisitorRow,
  VolunteerRequest,
  VolunteerResponse,
} from "./attendance-api";
import boardCheckin from "./attendance-fixtures/board-checkin.json";
import boardList from "./attendance-fixtures/board-list.json";
import childrenCreate from "./attendance-fixtures/children-create.json";
import childrenList from "./attendance-fixtures/children-list.json";
import childrenSearch from "./attendance-fixtures/children-search.json";
import childrenTick from "./attendance-fixtures/children-tick.json";
import childrenUntick from "./attendance-fixtures/children-untick.json";
import link from "./attendance-fixtures/link.json";
import locations from "./attendance-fixtures/locations.json";
import volunteer from "./attendance-fixtures/volunteer.json";

type Cases = { cases: readonly { response: unknown }[] };
type ResponseOf<F extends Cases> = F["cases"][number]["response"];
type Expect<T extends true> = T;

// JSON yang diimpor dilebarkan oleh TypeScript (true menjadi boolean, "children" menjadi string), jadi tipe klien
// dilebarkan dengan cara yang sama sebelum dibandingkan.
type Widen<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : T extends readonly (infer U)[]
        ? Widen<U>[]
        : T extends object
          ? { [K in keyof T]: Widen<T[K]> }
          : T;

// 1. Setiap jawaban contoh adalah jawaban sukses bertipe, atau salah satu bentuk galat yang dikenal.
type Matches<F extends Cases, Success> = [ResponseOf<F>] extends [Widen<Success> | ErrorBody] ? true : false;

// 2. Jawaban sukses di fixture punya persis field yang dikenal tipenya: field yang diganti nama, hilang, atau
//    bertambah di salah satu sisi menggagalkan build. TypeScript menambah field opsional dari contoh lain pada
//    gabungan objek JSON, jadi hanya field yang wajib yang dibandingkan.
type SuccessOf<F extends Cases, Key extends string> = Extract<ResponseOf<F>, Record<Key, unknown>>;
type RequiredKeys<T> = { [K in keyof T]-?: object extends Pick<T, K> ? never : K }[keyof T];
type SameKeys<A, B> = [RequiredKeys<A>] extends [RequiredKeys<B>]
  ? [RequiredKeys<B>] extends [RequiredKeys<A>]
    ? true
    : false
  : false;
type Item<T> = T extends readonly (infer U)[] ? U : never;

export type ContractChecks = [
  Expect<Matches<typeof locations, LocationsResponse>>,
  Expect<Matches<typeof volunteer, VolunteerResponse>>,
  Expect<Matches<typeof link, LinkContext>>,
  Expect<Matches<typeof childrenList, ChildrenResponse>>,
  Expect<Matches<typeof childrenTick, TickResponse>>,
  Expect<Matches<typeof childrenUntick, TickResponse>>,
  Expect<Matches<typeof childrenCreate, CreateChildResponse>>,
  Expect<Matches<typeof childrenSearch, SearchResponse>>,
  Expect<Matches<typeof boardList, BoardResponse>>,
  Expect<Matches<typeof boardCheckin, CheckInResponse>>,

  Expect<SameKeys<SuccessOf<typeof locations, "locations">, LocationsResponse>>,
  Expect<SameKeys<Item<SuccessOf<typeof locations, "locations">["locations"]>, AttendanceLocation>>,
  Expect<SameKeys<SuccessOf<typeof volunteer, "ok">, VolunteerResponse>>,
  Expect<SameKeys<SuccessOf<typeof link, "kind">, LinkContext>>,
  Expect<SameKeys<SuccessOf<typeof link, "kind">["session"], LinkContext["session"]>>,
  Expect<SameKeys<SuccessOf<typeof childrenList, "children">, ChildrenResponse>>,
  Expect<SameKeys<Item<SuccessOf<typeof childrenList, "children">["children"]>, ChildRow>>,
  Expect<SameKeys<SuccessOf<typeof childrenCreate, "child">, CreateChildResponse>>,
  Expect<SameKeys<SuccessOf<typeof childrenCreate, "child">["child"], ChildRow>>,
  Expect<SameKeys<SuccessOf<typeof childrenSearch, "results">, SearchResponse>>,
  Expect<SameKeys<Item<SuccessOf<typeof childrenSearch, "results">["results"]>, SearchResult>>,
  Expect<SameKeys<SuccessOf<typeof boardList, "members">, BoardResponse>>,
  Expect<SameKeys<Item<SuccessOf<typeof boardList, "members">["members"]>, BoardMember>>,
  Expect<SameKeys<SuccessOf<typeof boardCheckin, "member">, CheckInResponse>>,
  Expect<SameKeys<SuccessOf<typeof boardCheckin, "member">["member"], BoardMember>>,

  // Tick dan untick menjawab anak lokasi sesi (lengkap) atau anak lokasi lain (hanya id dan present).
  Expect<SameKeys<Extract<SuccessOf<typeof childrenTick, "child">["child"], { name: unknown }>, ChildRow>>,
  Expect<SameKeys<Exclude<SuccessOf<typeof childrenTick, "child">["child"], { name: unknown }>, VisitorRow>>,
  Expect<SameKeys<Extract<SuccessOf<typeof childrenUntick, "child">["child"], { name: unknown }>, ChildRow>>,
  Expect<SameKeys<Exclude<SuccessOf<typeof childrenUntick, "child">["child"], { name: unknown }>, VisitorRow>>,
];

// 3. Contoh permintaan dibaca langsung dengan `satisfies` terhadap tipe permintaannya.
export const checkedRequests = [
  volunteer.cases[0].request.body satisfies VolunteerRequest,
  childrenCreate.cases[0].request.body satisfies CreateChildRequest,
];
