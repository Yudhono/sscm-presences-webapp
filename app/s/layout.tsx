import type { Metadata } from "next";

// Halaman ini hanya dibuka dari tautan sesi yang dibagikan koordinator. Tidak boleh diindeks, dan referrer tidak
// dikirim ke situs lain. Tokennya ada di fragmen (#t=...), yang memang tidak pernah dikirim ke server.
export const metadata: Metadata = {
  title: "Presensi Kegiatan SSCM",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function SessionLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
