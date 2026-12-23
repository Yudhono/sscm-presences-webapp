# Fixture kontrak API presensi

Salinan manual dari `tests/Fixtures/presensi-api/` di repo Laravel (`laravel-react-example`), satu berkas per
route. Di sana berkas-berkas ini diputar ulang oleh `AttendanceContractTest`; di sini `src/lib/attendance-contract.ts`
mencocokkan tipe klien (`src/lib/attendance-api.ts`) dengannya, jadi field yang diganti namanya menggagalkan
`yarn build`.

- Sumber: repo Laravel, branch `develop`, commit `fc83e17` (merge PR #45). Fixture terakhir berubah di `b7ee84c`.
- Mengubah bentuk jawaban berarti mengubah berkasnya di repo Laravel dulu, lalu menyalin ulang seluruh folder
  ini dan mencatat commit barunya di baris di atas.
- Nilai di dalamnya hanya contoh; yang dipakai adalah nama field dan jenis nilainya.
