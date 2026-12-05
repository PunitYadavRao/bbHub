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

/** "HUB" as 5x7 pixel letters, drawn under the icon's BB. */
const HUB = [
  ["X...X", "X...X", "X...X", "XXXXX", "X...X", "X...X", "X...X"],
  ["X...X", "X...X", "X...X", "X...X", "X...X", "X...X", ".XXX."],
  ["XXXX.", "X...X", "X...X", "XXXX.", "X...X", "X...X", "XXXX."],
];
/** Size of one HUB pixel, in grid cells. */
const HUB_UNIT = 4;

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

    // The icon's white letters (no red tile), with blocky "HUB" letters under them.
    const icon = new window.Image();
    icon.onload = () => {
      const [sx, sy, sw, sh] = LETTERS;
      const width = GRID - 20;
      const height = (width * sh) / sw;
      const top = 6;
      shapes.push(
        sample(
          () => {
            bx.imageSmoothingEnabled = false;
            bx.drawImage(icon, sx, sy, sw, sh, (GRID - width) / 2, top, width, height);
            bx.fillStyle = "#fff";
            const gap = HUB_UNIT;
            const letter = 5 * HUB_UNIT;
            let x = (GRID - (HUB.length * letter + (HUB.length - 1) * gap)) / 2;
            const y = Math.round(top + height + 8);
            for (const rows of HUB) {
              rows.forEach((row, ry) => {
                [...row].forEach((on, rx) => {
                  if (on === "X") {
                    bx.fillRect(x + rx * HUB_UNIT, y + ry * HUB_UNIT, HUB_UNIT, HUB_UNIT);
                  }
                });
              });
              x += letter + gap;
            }
          },
          (green, alpha) => alpha > 100 && green > 180,
        ),
      );
    };
    icon.src = "/icon-512.png";

    // Which cells each shape fills, as index lists, so a frame only visits lit cells.
    const lit = (shape: boolean[]) => shape.flatMap((on, i) => (on ? [i] : []));
    const cellLists: number[][] = [];
    const cellsOf = (index: number) => {
      const shape = shapes[index];
      if (!shape) return [];
      return (cellLists[index] ??= lit(shape));
    };

    let cell = 0;
    let px = -1e4;
    let py = -1e4;
    let frame = 0;
    let visible = true;
    let dirty = true;
    let lastKey = "";
    const start = performance.now();

    const paint = (step: number, t: number) => {
      const fromIndex = step % shapes.length;
      const toIndex = (step + 1) % shapes.length;
      const from = shapes[fromIndex];
      const to = shapes[toIndex];
      const radius = cell * 14;
      // Cells lit in either shape; during a hold that is just the one shape.
      const cells =
        t === 0 || fromIndex === toIndex
          ? cellsOf(fromIndex)
          : [...new Set([...cellsOf(fromIndex), ...cellsOf(toIndex)])];

      const dots: number[] = [];
      for (const i of cells) {
        const x = i % GRID;
        const y = (i - x) / GRID;
        // A soft left-to-right sweep: dots stay put and shrink out or grow in.
        const local = Math.min(1, Math.max(0, t * 1.6 - (x / GRID) * 0.6));
        const ease = local * local * (3 - 2 * local);
        const weight = (from?.[i] ? 1 - ease : 0) + (to?.[i] ? ease : 0);
        if (weight < 0.02) continue;
        const full = (1 - (y / GRID) * 0.4) * cell * 0.82;
        let size = full * weight;
        let cx = x * cell + (full - size) / 2;
        let cy = y * cell + (full - size) / 2;
        const dx = cx - px;
        const dy = cy - py;
        if (Math.abs(dx) < radius && Math.abs(dy) < radius) {
          const near = 1 - Math.hypot(dx, dy) / radius;
          if (near > 0) {
            cx += dx * near * 0.3;
            cy += dy * near * 0.3;
            size *= 1 - near * 0.6;
          }
        }
        dots.push(cx, cy, size);
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // White halo behind the dots (drawn here, not as a CSS filter, so it costs nothing extra).
      const halo = (pad: number, alpha: number) => {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        for (let k = 0; k < dots.length; k += 3) {
          const size = dots[k + 2]!;
          ctx.rect(dots[k]! - pad, dots[k + 1]! - pad, size + pad * 2, size + pad * 2);
        }
        ctx.fill();
      };
      halo(cell * 0.7, 0.16);
      halo(cell * 0.14, 0.85);
      ctx.globalAlpha = 1;
      ctx.fillStyle = brand;
      ctx.beginPath();
      for (let k = 0; k < dots.length; k += 3) {
        ctx.rect(dots[k]!, dots[k + 1]!, dots[k + 2]!, dots[k + 2]!);
      }
      ctx.fill();
    };

    const draw = (now: number) => {
      frame = 0;
      if (!visible) return;
      const elapsed = Math.max(0, now - start);
      const step = still ? 0 : Math.floor(elapsed / (HOLD_MS + MORPH_MS));
      const t = still ? 0 : Math.max(0, (elapsed % (HOLD_MS + MORPH_MS)) - HOLD_MS) / MORPH_MS;
      // Only repaint when the picture changes: mid-wipe, pointer moved, resized or new shape.
      const key = `${step % Math.max(1, shapes.length)}:${shapes.length}`;
      if (dirty || t > 0 || key !== lastKey) {
        paint(step, t);
        dirty = false;
        lastKey = key;
      }
      frame = requestAnimationFrame(draw);
    };
    const wake = () => {
      dirty = true;
      if (!frame && visible) frame = requestAnimationFrame(draw);
    };

    const resize = () => {
      canvas.width = canvas.height = canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1);
      cell = canvas.width / GRID;
      wake();
    };
    const move = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const scale = canvas.width / box.width;
      px = (event.clientX - box.left) * scale;
      py = (event.clientY - box.top) * scale;
      wake();
    };
    const leave = () => {
      px = py = -1e4;
      wake();
    };

    // Stop entirely while the hero is scrolled out of view.
    const seen = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      if (visible) wake();
    });
    seen.observe(canvas);

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    return () => {
      icon.onload = null;
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      seen.disconnect();
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
    };
  }, []);

  return <canvas ref={ref} className="bust" aria-hidden="true" />;
}
