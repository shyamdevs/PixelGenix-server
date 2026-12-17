"use client";
import { useEffect, useRef } from "react";
import "./Watcher.css";

/* Eye tracker (from Bencho, MIT: bencho.dev/licence), trimmed to the Cube shape with Slant eyes.
   THE EYES ARE ON THE BALL, NOT IN FRONT OF IT: each eye is a point on a sphere. Looking sideways turns
   the sphere, so the eye heading for the rim moves less and narrows. That foreshortening makes it read round.
   Written straight to the DOM every frame, never through state: a pointer move is not a render. */
const R = 50;
const GAP = 0.19; /* half the gap between the eyes, as a fraction of the radius */
const TILT = 64;  /* a glance to a corner leans the pair */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function Watcher({ follow = 60, bounce = 30, size = 64 }) {
  const box = useRef(null);
  const eyes = useRef([]);
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };
    let raf = 0, prev = 0, blink = 0, nextBlink = performance.now() + 2200;
    const tick = now => {
      const dt = prev ? Math.min(2.5, (now - prev) / 16.67) : 1;
      prev = now;
      if (still) { t.x = t.tx; t.y = t.ty; }
      else { /* one spring for both axes; bounce loosens the damping */
        const d = 0.34 - (bounce / 100) * 0.22;
        t.vx += ((t.tx - t.x) * 0.06 - t.vx * d) * dt; t.vy += ((t.ty - t.y) * 0.06 - t.vy * d) * dt;
        t.x += t.vx * dt; t.y += t.vy * dt;
      }
      /* a blink is 160ms down and up */
      if (now > nextBlink) { blink = now; nextBlink = now + 2600 + Math.random() * 3200; }
      const lid = now - blink < 160 ? 1 - 0.9 * Math.sin(((now - blink) / 160) * Math.PI) : 1;
      const yaw = Math.asin(clamp(t.x, -0.92, 0.92)), pitch = -Math.asin(clamp(t.y, -0.92, 0.92));
      [-GAP, GAP].forEach((x0, i) => {
        const g = eyes.current[i];
        if (!g) return;
        const z0 = Math.sqrt(1 - x0 * x0);
        const x1 = x0 * Math.cos(yaw) + z0 * Math.sin(yaw), z1 = -x0 * Math.sin(yaw) + z0 * Math.cos(yaw);
        const y2 = -z1 * Math.sin(pitch), near = clamp(z1 * Math.cos(pitch), 0, 1);
        const k = 0.45 + 0.55 * near;
        /* the size is written as a size, never a scale, so corners stay round */
        const w = 9 * k * (0.7 + 0.3 * near), h = Math.max(0.6, 15 * k * lid);
        const rect = g.firstChild;
        rect.setAttribute("x", -w / 2); rect.setAttribute("y", -h / 2);
        rect.setAttribute("width", w); rect.setAttribute("height", h);
        rect.setAttribute("rx", Math.min(4.5, w / 2, h / 2));
        g.setAttribute("transform", `translate(${50 + x1 * R} ${50 + y2 * R}) rotate(${TILT * t.x * t.y})`);
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    /* the face goes where you are, anywhere on the page */
    const aim = e => {
      const r = box.current.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1;
      const far = Math.min(0.5, Math.tanh(d / 220) * (follow / 100) * 1.5);
      t.tx = (dx / d) * far; t.ty = (dy / d) * far;
    };
    const rest = () => { t.tx = 0; t.ty = 0; };
    window.addEventListener("pointermove", aim, { passive: true });
    document.documentElement.addEventListener("pointerleave", rest);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("pointermove", aim); document.documentElement.removeEventListener("pointerleave", rest); };
  }, [follow, bounce]);

  return <svg ref={box} className="eyt-ball" viewBox="0 0 100 100" style={{ width: size, height: size }} aria-hidden="true">
    <path className="eyt-body" d="M30 6 H70 A24 24 0 0 1 94 30 V70 A24 24 0 0 1 70 94 H30 A24 24 0 0 1 6 70 V30 A24 24 0 0 1 30 6 Z" />
    {[0, 1].map(i => <g key={i} ref={n => { eyes.current[i] = n; }}><rect className="eyt-eye" /></g>)}
  </svg>;
}
