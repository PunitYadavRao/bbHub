/**
 * Vercel entry point. Vercel serves the default export of a root `index.js` that uses Hono.
 * It wraps the compiled API in dist/ (built by the buildCommand in vercel.json), so Vercel
 * doesn't re-type-check the TypeScript with its own, different compiler settings.
 * Local dev uses src/dev.ts; Cloudflare uses src/worker.ts.
 */
import { Hono } from "hono";
import { app } from "./dist/app.js";

export default new Hono().route("/", app);
