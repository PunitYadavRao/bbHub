import { join } from "node:path";
import { config as loadEnv } from "dotenv";
import { PORTS } from "@bbhub/config";
import { serve } from "@hono/node-server";
import { app } from "./app.js";

loadEnv({ path: join(import.meta.dirname, "../../../.env") });
loadEnv();

const port = Number(process.env.API_PORT ?? PORTS.api);

serve(
  {
    fetch: app.fetch,
    port,
  },
  (info) => {
    console.log(`[api] BBHub Hono API listening on http://localhost:${info.port}`);
  },
);
