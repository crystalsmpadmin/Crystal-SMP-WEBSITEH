"use client";
import { useEffect, useState } from "react";

/** A number that counts up to its value when the page opens. With reduced motion (or no script) it just shows the number. */
export function CountUp({ value }: { value: number }) {
  const [n, setN] = useState(value);
  useEffect(() => {
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const from = Math.max(0, Math.min(value, Math.round(value * 0.6)));
    const t0 = performance.now(), ms = 900;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setN(Math.round(from + (value - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className="tabular-nums">{n}</span>;
}
