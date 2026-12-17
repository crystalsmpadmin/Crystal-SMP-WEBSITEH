"use client";
import { useEffect } from "react";

/** A short burst of confetti after a successful purchase. Skipped for people who asked for less motion or switched animations off. */
export function Confetti({ fire }: { fire: boolean }) {
  useEffect(() => {
    if (!fire || typeof document === "undefined") return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    try { if (localStorage.getItem("ts.shop.motion") === "off") return; } catch { /* no storage: animate */ }
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:60";
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = (canvas.width = innerWidth * dpr), h = (canvas.height = innerHeight * dpr);
    document.body.appendChild(canvas);
    const css = getComputedStyle(document.documentElement);
    const colors = ["--a300", "--a400", "--a500"].map((v) => css.getPropertyValue(v).trim()).filter(Boolean).concat(["#fff", "#f472b6", "#60a5fa", "#4ade80"]);
    const parts = Array.from({ length: 110 }, () => ({
      x: w / 2 + (Math.random() - 0.5) * w * 0.2, y: h * 0.35, vx: (Math.random() - 0.5) * 16 * dpr, vy: (-Math.random() * 14 - 4) * dpr,
      s: (4 + Math.random() * 6) * dpr, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: colors[Math.floor(Math.random() * colors.length)]!,
    }));
    const t0 = performance.now();
    let raf = 0;
    const frame = (t: number) => {
      const age = t - t0;
      ctx.clearRect(0, 0, w, h);
      for (const p of parts) {
        p.vy += 0.45 * dpr; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.vx *= 0.99;
        ctx.save(); ctx.globalAlpha = Math.max(0, 1 - age / 1900); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
      }
      if (age < 1900) raf = requestAnimationFrame(frame); else canvas.remove();
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); canvas.remove(); };
  }, [fire]);
  return null;
}
