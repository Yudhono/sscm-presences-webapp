import { format, parseISO } from "date-fns";
import { id as localeId } from "date-fns/locale";

/** "2026-12-22" -> "22 Desember 2026". */
export function formatDate(isoDate: string): string {
  return format(parseISO(isoDate), "d MMMM yyyy", { locale: localeId });
}

const wibClock = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * Waktu UTC dari server ("2026-12-22T13:00:00Z") -> jam WIB "20.00", sama dengan zona waktu server
 * (config attendance.timezone), apa pun zona waktu HP-nya.
 */
export function formatTime(isoDateTime: string): string {
  const parts = wibClock.formatToParts(new Date(isoDateTime));
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${pick("hour")}.${pick("minute")}`;
}

/** Urutan daftar: nama tanpa membedakan huruf besar-kecil, lalu id (sama seperti server). */
export function byName<T extends { name: string; id: number }>(a: T, b: T): number {
  return a.name.localeCompare(b.name, "id", { sensitivity: "base" }) || a.id - b.id;
}
