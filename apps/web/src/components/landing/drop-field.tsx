"use client";

import { useEffect, useRef } from "react";
import { MASK, MASK_GRID } from "./dot-field";

const FALL_MS = 900;
/** How fast the ripple travels, in CSS pixels per millisecond. */
const RIPPLE_SPEED = 0.55;
const RIPPLE_WIDTH = 90;
/** One drop, then a rest, then the next one. */
const CYCLE_MS = 6500;
/** The drop card starts fading this long before the next drop falls. */
const CARD_EXIT_MS = 900;
/** Where the drop lands on the mask, in mask units. */
const LAND = [48, 40] as const;

type Dot = { x: number; y: number; far: number; mask: boolean };

/**
 * The dots behind the red page. The whole grid is the campus: a single drop falls, its ripple
 * crosses every dot, and the anonymous mask appears where it landed. The mask is drawn over the
 * `.band-art` element, so the layout decides where it sits.
 */
export function DropField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const art = canvas?.parentElement?.querySelector<HTMLElement>(".band-art");
    const ctx = canvas?.getContext("2d");
    if (!canvas || !art || !ctx) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shape = new Path2D(MASK);
    const grid = document.createElement("canvas");

    let dots: Dot[] = [];
    /** Distance between dots, in CSS pixels. */
    let pitch = 12;
    let ratio = 1;
    let width = 0;
    let height = 0;
    let landX = 0;
    let landY = 0;
    let px = -1e4;
    let py = -1e4;
    let frame = 0;
    let start = 0;

    const layout = () => {
      const box = canvas.getBoundingClientRect();
      const spot = art.getBoundingClientRect();
      ratio = Math.min(2, window.devicePixelRatio || 1);
      width = box.width;
      height = box.height;
      pitch = width < 700 ? 9 : 12;
      canvas.width = grid.width = Math.round(width * ratio);
      canvas.height = grid.height = Math.round(height * ratio);

      // The mask is about 92 x 50 units, centred on (48, 47).
      const unit = Math.min(spot.width / 92, spot.height / 52);
      const left = spot.left - box.left + spot.width / 2 - 48 * unit;
      const top = spot.top - box.top + spot.height / 2 - 47 * unit;
      landX = left + LAND[0] * unit;
      landY = top + LAND[1] * unit;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const gx = grid.getContext("2d");
      dots = [];
      if (gx) {
        gx.fillStyle = "rgb(255 255 255 / 0.17)";
        gx.scale(ratio, ratio);
      }
      // Start from the middle of the mask so it comes out symmetrical.
      for (let x = landX % pitch; x < width; x += pitch) {
        for (let y = landY % pitch; y < height; y += pitch) {
          gx?.fillRect(x - 1, y - 1, 2, 2);
          const u = (x - left) / unit;
          const v = (y - top) / unit;
          const inside = u > 0 && v > 0 && u < MASK_GRID && v < MASK_GRID;
          dots.push({
            x,
            y,
            far: Math.hypot(x - landX, y - landY),
            mask: inside && ctx.isPointInPath(shape, u, v, "evenodd"),
          });
        }
      }
    };

    const paint = (elapsed: number) => {
      const clock = elapsed % CYCLE_MS;
      const first = elapsed < CYCLE_MS;
      const ring = still ? Number.POSITIVE_INFINITY : (clock - FALL_MS) * RIPPLE_SPEED;
      // The 9 PM drop card shows from each landing until just before the next drop falls.
      const state = still || (clock >= FALL_MS && clock < CYCLE_MS - CARD_EXIT_MS) ? "on" : "off";
      if (art.dataset.drop !== state) art.dataset.drop = state;

      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(grid, 0, 0, width, height);
      ctx.fillStyle = "#fff";

      for (const dot of dots) {
        // 0 far from the ripple, 1 on its crest. It softens as it travels.
        const crest = Math.max(0, 1 - Math.abs(dot.far - ring) / RIPPLE_WIDTH) * (ring > 0 ? 1 : 0);
        let size = 0;
        let alpha = 1;
        let { x, y } = dot;
        if (dot.mask) {
          const grown = first ? Math.min(1, Math.max(0, (ring - dot.far) / 70)) : 1;
          size = grown * (pitch * 0.66 + crest * pitch * 0.26);
          const dx = x - px;
          const dy = y - py;
          const near = 1 - Math.hypot(dx, dy) / 90;
          if (near > 0) {
            x += dx * near * 0.35;
            y += dy * near * 0.35;
            size *= 1 - near * 0.6;
          }
        } else if (crest > 0.04) {
          size = 2 + crest * 2;
          alpha = crest * Math.max(0.12, 0.6 - dot.far / 1600);
        }
        if (size < 0.2) continue;
        ctx.globalAlpha = alpha;
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
      }
      ctx.globalAlpha = 1;

      // The drop itself, with a short trail.
      if (!still && clock < FALL_MS) {
        const t = clock / FALL_MS;
        const y = -20 + (landY + 20) * t * t;
        const side = pitch * 0.9;
        for (let i = 0; i < 5; i++) {
          ctx.globalAlpha = 1 - i * 0.2;
          ctx.fillRect(landX - side / 2, y - side / 2 - i * pitch * (0.4 + t), side, side);
        }
        ctx.globalAlpha = 1;
      }
    };

    const loop = (now: number) => {
      start ||= now;
      paint(now - start);
      frame = requestAnimationFrame(loop);
    };

    // Runs only while the page is on screen; the first drop waits until it is properly in view.
    const watch = new IntersectionObserver(
      ([entry]) => {
        cancelAnimationFrame(frame);
        if (entry?.isIntersecting && !still) frame = requestAnimationFrame(loop);
      },
      { threshold: 0.35 },
    );
    const resize = new ResizeObserver(() => {
      layout();
      paint(start ? performance.now() - start : 0);
    });
    const move = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      px = event.clientX - box.left;
      py = event.clientY - box.top;
    };
    const leave = () => {
      px = py = -1e4;
    };

    const band = canvas.parentElement;
    resize.observe(canvas);
    watch.observe(canvas);
    band?.addEventListener("pointermove", move);
    band?.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      resize.disconnect();
      band?.removeEventListener("pointermove", move);
      band?.removeEventListener("pointerleave", leave);
    };
  }, []);

  return <canvas ref={ref} className="band-dots" aria-hidden="true" />;
}
