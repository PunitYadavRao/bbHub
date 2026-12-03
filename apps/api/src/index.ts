/**
 * Vercel entry point. Vercel's Hono support looks for `src/index.ts` and serves its default
 * export as a function. Local dev uses `dev.ts`; Cloudflare uses `worker.ts`.
 */
import { app } from "./app.js";

export default app;
