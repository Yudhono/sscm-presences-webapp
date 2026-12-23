"use client";
import { useCallback, useEffect, useState } from "react";

/** Hitung mundur dalam detik (untuk Retry-After): start(n) mulai, `seconds` turun ke 0 lalu berhenti. */
export function useCountdown() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  const start = useCallback((value: number) => setSeconds(Math.max(0, Math.ceil(value))), []);
  const stop = useCallback(() => setSeconds(0), []);

  return { seconds, start, stop };
}
