import "dotenv/config";
import { PORTS } from "@bbhub/config";
import { serve } from "@hono/node-server";
import { app } from "./app.js";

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
