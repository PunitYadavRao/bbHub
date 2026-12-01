import { app } from "./app.js";
export { DropRoom } from "./durable/drop-room.js";

export type WorkerEnv = {
  HYPERDRIVE?: { connectionString: string };
  DATABASE_URL?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  BETTER_AUTH_SECRET?: string;
  EMAIL_HMAC_PEPPER?: string;
  THREAD_ALIAS_SECRET?: string;
  IP_HASH_SALT?: string;
  DROP_ROOM?: DurableObjectNamespace;
};

export default {
  fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext) {
    if (env.HYPERDRIVE?.connectionString && !process.env.DATABASE_URL) {
      process.env.DATABASE_URL = env.HYPERDRIVE.connectionString;
    }
    const url = new URL(request.url);
    if (env.DROP_ROOM && url.pathname.startsWith("/drops/") && url.pathname.endsWith("/ws")) {
      const dropId = url.pathname.split("/")[2] ?? "global";
      const stub = env.DROP_ROOM.get(env.DROP_ROOM.idFromName(dropId));
      return stub.fetch(request);
    }
    return app.fetch(request, env, ctx);
  },
};
