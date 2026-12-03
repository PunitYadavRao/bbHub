"use client";

import { useEffect, useRef } from "react";

/** The mask is drawn on a square this many units wide. */
export const MASK_GRID = 96;
const GRID = MASK_GRID;
const HOLD_MS = 2600;
const MORPH_MS = 1600;

// A masquerade mask with two eye holes, in grid units.
export const MASK =
  "M4 34C16 22 34 22 48 32C62 22 80 22 92 34C94 56 82 74 66 72C56 71 54 60 48 60C42 60 40 71 30 72C14 74 2 56 4 34Z" +
  "M18 44C24 36 34 38 40 47C32 55 22 54 18 44ZM78 44C72 36 62 38 56 47C64 55 74 54 78 44Z";

/** Where the two white B's sit inside /icon-512.png: x, y, width, height. */
const LETTERS = [117, 173, 278, 170] as const;

/** Red square dots that wipe between an anonymous mask and the icon's BB, and part around the pointer. */
export function DotField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    const buffer = document.createElement("canvas");
    const bx = buffer.getContext("2d", { willReadFrequently: true });
    if (!canvas || !ctx || !bx) return;
    buffer.width = buffer.height = GRID;

    // Paints a shape and returns which grid cells it covers.
    const sample = (paint: () => void, keep: (green: number, alpha: number) => boolean) => {
      bx.clearRect(0, 0, GRID, GRID);
      paint();
      const data = bx.getImageData(0, 0, GRID, GRID).data;
      return Array.from({ length: GRID * GRID }, (_, i) =>
        keep(data[i * 4 + 1] ?? 0, data[i * 4 + 3] ?? 0),
      );
    };

    const brand = getComputedStyle(document.documentElement).getPropertyValue("--brand");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shapes = [
      sample(
        () => bx.fill(new Path2D(MASK), "evenodd"),
        (_green, alpha) => alpha > 100,
      ),
    ];

    // Only the white letters of the icon (no red tile), scaled up to fill the field.
    const icon = new window.Image();
    icon.onload = () => {
      const [sx, sy, sw, sh] = LETTERS;
      const width = GRID - 4;
      const height = (width * sh) / sw;
      shapes.push(
        sample(
          () => {
            bx.imageSmoothingEnabled = false;
            bx.drawImage(icon, sx, sy, sw, sh, 2, (GRID - height) / 2, width, height);
          },
          (green, alpha) => alpha > 100 && green > 180,
        ),
      );
    };
    icon.src = "/icon-512.png";

    let cell = 0;
    let px = -1e4;
    let py = -1e4;
    let frame = 0;
    const start = performance.now();

    const draw = (now: number) => {
      const elapsed = Math.max(0, now - start);
      const step = still ? 0 : Math.floor(elapsed / (HOLD_MS + MORPH_MS));
      const t = still ? 0 : Math.max(0, (elapsed % (HOLD_MS + MORPH_MS)) - HOLD_MS) / MORPH_MS;
      const from = shapes[step % shapes.length];
      const to = shapes[(step + 1) % shapes.length];
      const radius = cell * 14;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = brand;
      for (let x = 0; x < GRID; x++) {
        // A soft left-to-right sweep: dots stay put and shrink out or grow in.
        const local = Math.min(1, Math.max(0, t * 1.6 - (x / GRID) * 0.6));
        const ease = local * local * (3 - 2 * local);
        for (let y = 0; y < GRID; y++) {
          const i = y * GRID + x;
          const weight = (from?.[i] ? 1 - ease : 0) + (to?.[i] ? ease : 0);
          if (weight < 0.02) continue;
          const full = (1 - (y / GRID) * 0.4) * cell * 0.82;
          let size = full * weight;
          let cx = x * cell + (full - size) / 2;
          let cy = y * cell + (full - size) / 2;
          const dx = cx - px;
          const dy = cy - py;
          const near = 1 - Math.hypot(dx, dy) / radius;
          if (near > 0) {
            cx += dx * near * 0.3;
            cy += dy * near * 0.3;
            size *= 1 - near * 0.6;
          }
          ctx.fillRect(cx, cy, size, size);
        }
      }
      frame = requestAnimationFrame(draw);
    };

    const resize = () => {
      canvas.width = canvas.height = canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1);
      cell = canvas.width / GRID;
    };
    const move = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const scale = canvas.width / box.width;
      px = (event.clientX - box.left) * scale;
      py = (event.clientY - box.top) * scale;
    };
    const leave = () => {
      px = py = -1e4;
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    frame = requestAnimationFrame(draw);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    return () => {
      icon.onload = null;
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
    };
  }, []);

  return <canvas ref={ref} className="bust" aria-hidden="true" />;
}
