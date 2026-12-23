"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useForm, Controller, SubmitHandler } from "react-hook-form";
import { format } from "date-fns";
import Swal from "sweetalert2";
import { Button } from "@/src/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";
import { DatePicker } from "@/src/components/ui/datePicker";
import { FieldError } from "@/src/components/ui/field-error";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/src/components/ui/select";
import { Textarea } from "@/src/components/ui/textarea";
import LoadingSpinner from "./loading-spinner";

import {
  ApiFailure,
  AttendanceLocation,
  VolunteerRequest,
  failureMessage,
  getLocations,
  postVolunteer,
} from "@/src/lib/attendance-api";
import { useCountdown } from "@/src/lib/use-countdown";
import { resolver } from "@/src/lib/form-resolvers";
import { IFormInput } from "@/src/lib/form-types";

const emptyValues: IFormInput = {
  event_date: "",
  location: "",
  name: "",
  contact: "",
  instance: "",
  status: "",
  participant_type: "",
  intention: "",
  intention_desc: "",
  faculty_or_organitation: "",
};

// Nama field di server (Laravel) yang berbeda dari nama field di form ini.
const serverFieldToFormField: Record<string, keyof IFormInput> = {
  attendance_date: "event_date",
};

type LocationsState =
  | { status: "loading" }
  | { status: "ready"; list: AttendanceLocation[] }
  | { status: "error"; failure: ApiFailure };

type Notice = { failure: ApiFailure; extra?: string[] };

export function CardWithForm() {
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [locations, setLocations] = useState<LocationsState>({ status: "loading" });
  // Slug dari ?lokasi=<slug> (alamat QR lokasi). null = belum dibaca atau tidak ada.
  const [slugFromUrl, setSlugFromUrl] = useState<string | null>(null);
  const [urlRead, setUrlRead] = useState<boolean>(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const lastPayload = useRef<VolunteerRequest | null>(null);
  const honeypot = useRef<HTMLInputElement>(null);
  const { seconds: waitSeconds, start: startWait, stop: stopWait } = useCountdown();

  const {
    control,
    handleSubmit,
    watch,
    reset,
    setValue,
    setError,
    formState: { errors },
  } = useForm({
    resolver: resolver,
    defaultValues: emptyValues,
  });

  const [status, intention, location] = watch(["status", "intention", "location"]);

  const loadLocations = useCallback(() => {
    setLocations({ status: "loading" });
    getLocations().then((result) => {
      setLocations(
        result.ok
          ? { status: "ready", list: result.data.locations }
          : { status: "error", failure: result.failure }
      );
    });
  }, []);

  useEffect(() => {
    const slug = new URLSearchParams(window.location.search).get("lokasi");
    setSlugFromUrl(slug && slug.trim() !== "" ? slug.trim() : null);
    setUrlRead(true);
    loadLocations();
  }, [loadLocations]);

  // Alamat dari QR menang bila slug-nya dikenal; bila daftar lokasi tidak bisa dimuat, slug tetap dipakai dan
  // server yang memastikan lokasinya (jawaban 422 muncul di field lokasi).
  const known =
    slugFromUrl !== null && locations.status === "ready"
      ? locations.list.find((item) => item.slug === slugFromUrl) ?? null
      : null;
  const fixedSlug =
    slugFromUrl !== null && (known !== null || locations.status === "error")
      ? slugFromUrl
      : null;
  const unknownSlug =
    slugFromUrl !== null && locations.status === "ready" && known === null;

  useEffect(() => {
    if (fixedSlug !== null) setValue("location", fixedSlug, { shouldValidate: false });
  }, [fixedSlug, setValue]);

  const send = useCallback(
    async (payload: VolunteerRequest) => {
      lastPayload.current = payload;
      setIsLoading(true);
      setNotice(null);
      stopWait();

      const result = await postVolunteer(payload);
      setIsLoading(false);

      if (result.ok) {
        lastPayload.current = null;
        Swal.fire({
          title: "Terimakasih",
          text: "Sampai bertemu di kegiatan selanjutnya ^_^",
          icon: "success",
        });
        reset({ ...emptyValues, location: payload.location });
        if (honeypot.current) honeypot.current.value = "";
        return;
      }

      const failure = result.failure;

      if (failure.kind === "validation") {
        // Isian dipertahankan; tiap galat server dipasang di field yang sama di form.
        const unplaced: string[] = [];
        Object.entries(failure.errors).forEach(([key, messages]) => {
          const field = serverFieldToFormField[key] ?? key;
          if (field in emptyValues) {
            setError(field as keyof IFormInput, {
              type: "server",
              message: messages.join(" "),
            });
          } else {
            unplaced.push(...messages);
          }
        });
        if (unplaced.length > 0) setNotice({ failure, extra: unplaced });
        return;
      }

      if (failure.kind === "rate_limited") startWait(failure.retryAfter);
      setNotice({ failure });
    },
    [reset, setError, startWait, stopWait]
  );

  const onSubmit: SubmitHandler<IFormInput> = (data) => {
    const date = data.event_date as unknown as Date | string;

    send({
      location: data.location,
      attendance_date: date instanceof Date ? format(date, "yyyy-MM-dd") : date,
      name: data.name,
      contact: data.contact,
      status: data.status,
      instance: data.instance ?? "",
      faculty_or_organitation: data.faculty_or_organitation ?? "",
      participant_type: data.participant_type,
      intention: data.intention,
      intention_desc: data.intention_desc ?? "",
      website: honeypot.current?.value ?? "",
    });
  };

  const retry = () => {
    if (lastPayload.current) send(lastPayload.current);
  };

  const retryable =
    notice !== null &&
    ["network", "server", "rate_limited", "not_configured"].includes(notice.failure.kind);

  return (
    <Card className="w-full">
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <CardHeader>
          <CardTitle>Save Street Child Malang</CardTitle>
          <CardDescription>Absensi Kegiatan SSCM</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid w-full items-center gap-4">
            {urlRead && (
              <div className="flex flex-col space-y-1.5">
                <Label htmlFor="location">Lokasi</Label>
                {fixedSlug !== null ? (
                  <p
                    id="location"
                    data-testid="location-fixed"
                    className="rounded-md border border-input bg-muted px-3 py-2 text-sm"
                  >
                    {known?.name ?? fixedSlug}
                  </p>
                ) : locations.status === "loading" ? (
                  <p className="text-sm text-muted-foreground">Memuat lokasi...</p>
                ) : locations.status === "error" ? (
                  <div className="flex flex-col gap-2">
                    <p role="alert" className="text-left text-red-500 text-sm">
                      {failureMessage(locations.failure)}
                    </p>
                    <Button type="button" variant="outline" onClick={loadLocations}>
                      Muat ulang lokasi
                    </Button>
                  </div>
                ) : (
                  <>
                    {unknownSlug && (
                      <p className="text-left text-sm text-amber-700">
                        Lokasi dari alamat ini tidak ditemukan atau sudah tidak aktif. Pilih lokasi di bawah.
                      </p>
                    )}
                    <Controller
                      name="location"
                      control={control}
                      render={({ field }) => (
                        <Select
                          onValueChange={field.onChange}
                          value={field.value}
                        >
                          <SelectTrigger id="location" data-testid="location-select">
                            <SelectValue placeholder="Pilih lokasi" />
                          </SelectTrigger>
                          <SelectContent>
                            {locations.list.map((item) => (
                              <SelectItem key={item.slug} value={item.slug}>
                                {item.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </>
                )}
                <FieldError error={errors?.location} />
              </div>
            )}
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="datePicker">Tanggal Kegiatan</Label>
              <Controller
                name="event_date"
                control={control}
                render={({ field }) => (
                  <DatePicker date={field.value} setDate={field.onChange} />
                )}
              />
              <FieldError error={errors?.event_date} />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="name">Nama Lengkap</Label>
              <Controller
                name="name"
                control={control}
                render={({ field }) => <Input id="name" {...field} />}
              />
              <FieldError error={errors?.name} />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="contact">Contact (WA/Sosial Media)</Label>
              <Controller
                name="contact"
                control={control}
                render={({ field }) => <Input id="contact" {...field} />}
              />
              <FieldError error={errors?.contact} />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="status">Status</Label>
              <Controller
                name="status"
                control={control}
                render={({ field }) => (
                  <Select
                    onValueChange={field.onChange}
                    value={field.value}
                  >
                    <SelectTrigger id="status">
                      <SelectValue placeholder="Pilih" />
                    </SelectTrigger>

                    <SelectContent>
                      <SelectItem value="MAHASISWA">Mahasiswa</SelectItem>
                      <SelectItem value="BEKERJA">Bekerja</SelectItem>
                      <SelectItem value="OTHER_STATUS">Lainnya</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldError error={errors?.status} />
            </div>

            {status === "MAHASISWA" && (
              <>
                <Label htmlFor="instance" className="-mb-3">
                  Kampus
                </Label>
                <Controller
                  name="instance"
                  control={control}
                  render={({ field }) => (
                    <Select
                      onValueChange={field.onChange}
                      value={field.value}
                    >
                      <SelectTrigger id="instance">
                        <SelectValue placeholder="Pilih Kampus" />
                      </SelectTrigger>
                      <SelectContent position="popper">
                        <SelectItem value="UB">UB</SelectItem>
                        <SelectItem value="UM">UM</SelectItem>
                        <SelectItem value="UMM">UMM</SelectItem>
                        <SelectItem value="MACHUNG">Ma Chung</SelectItem>
                        <SelectItem value="UIN">UIN</SelectItem>
                        <SelectItem value="UNISMA">UNISMA</SelectItem>
                        <SelectItem value="POLINEMA">POLINEMA</SelectItem>
                        <SelectItem value="UNMER_MALANG">UNMER</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldError error={errors?.instance} className="-mt-3" />
              </>
            )}
            {["OTHER_STATUS", "BEKERJA"].includes(status) && (
              <>
                <Label htmlFor="instance" className="-mb-3">
                  Instansi
                </Label>
                <Controller
                  name="instance"
                  control={control}
                  render={({ field }) => <Input id="instance" {...field} />}
                />
                <FieldError error={errors?.instance} className="-mt-3" />
              </>
            )}
            {["MAHASISWA"].includes(status) && (
              <>
                <Label htmlFor="faculty_or_organitation" className="-mb-3">
                  Fakultas/Organisasi
                </Label>
                <Controller
                  name="faculty_or_organitation"
                  control={control}
                  render={({ field }) => (
                    <Input id="faculty_or_organitation" {...field} />
                  )}
                />
                <FieldError error={errors?.faculty_or_organitation} className="-mt-3" />
              </>
            )}

            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="participant_type">Datang sebagai?</Label>
              <Controller
                name="participant_type"
                control={control}
                render={({ field }) => (
                  <Select
                    onValueChange={field.onChange}
                    value={field.value}
                  >
                    <SelectTrigger id="participant_type">
                      <SelectValue placeholder="Pilih" />
                    </SelectTrigger>

                    <SelectContent>
                      <SelectItem value="CREW">Crew (Pengurus Inti)</SelectItem>
                      <SelectItem value="Volunteer">Volunteer</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldError error={errors?.participant_type} />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="intention">Tujuan</Label>
              <Controller
                name="intention"
                control={control}
                render={({ field }) => (
                  <Select
                    onValueChange={field.onChange}
                    value={field.value}
                  >
                    <SelectTrigger id="intention">
                      <SelectValue placeholder="Pilih" />
                    </SelectTrigger>

                    <SelectContent>
                      <SelectItem value="event_volunteer">
                        Volunteer Kegiatan
                      </SelectItem>
                      <SelectItem value="interview">Wawancara</SelectItem>
                      <SelectItem value="survey_1">Survey 1</SelectItem>
                      <SelectItem value="survey_2">Survey 2</SelectItem>
                      <SelectItem value="survey_3">Survey 3</SelectItem>
                      <SelectItem value="other">Lainnya</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldError error={errors?.intention} />
            </div>
            <div className="flex flex-col space-y-1.5">
              {intention === "other" && (
                <>
                  <Label htmlFor="intention_desc">
                    Deskripsikan Keperluan Anda
                  </Label>
                  <Controller
                    name="intention_desc"
                    control={control}
                    render={({ field }) => (
                      <Textarea
                        id="intention_desc"
                        {...field}
                        placeholder="Type your message here."
                      />
                    )}
                  />
                  <FieldError error={errors?.intention_desc} className="-mt-3" />
                </>
              )}
            </div>

            {/* Kolom jebakan: tidak terlihat dan tidak bisa dituju dengan papan ketik; bot yang mengisinya
                dijawab sukses oleh server tanpa disimpan. */}
            <div
              aria-hidden="true"
              style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}
            >
              <label htmlFor="website">Website</label>
              <input
                ref={honeypot}
                id="website"
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                defaultValue=""
              />
            </div>

            {notice && (
              <div
                role="alert"
                data-testid="submit-notice"
                className="flex flex-col gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-left text-sm text-red-700"
              >
                <p>{failureMessage(notice.failure)}</p>
                {notice.extra?.map((message) => (
                  <p key={message}>{message}</p>
                ))}
                {retryable && (
                  <Button
                    type="button"
                    variant="outline"
                    data-testid="submit-retry"
                    onClick={retry}
                    disabled={isLoading || waitSeconds > 0}
                  >
                    {waitSeconds > 0 ? `Coba lagi (${waitSeconds} detik)` : "Coba lagi"}
                  </Button>
                )}
              </div>
            )}
          </div>
        </CardContent>
        <CardFooter className="flex justify-between">
          <Button
            type="submit"
            className="w-full"
            disabled={isLoading || (location === "" && locations.status === "loading")}
          >
            {isLoading ? (
              <>
                <LoadingSpinner />
              </>
            ) : (
              "Submit"
            )}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
