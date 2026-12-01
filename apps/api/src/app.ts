import { Hono } from "hono";
import { cors } from "hono/cors";
import { type ApiEnv, sessionMiddleware } from "./lib/middleware.js";
import { adminRoute } from "./routes/admin.js";
import { authRoute } from "./routes/auth.js";
import { campusesRoute } from "./routes/campuses.js";
import { commentsRoute } from "./routes/comments.js";
import { dropsRoute } from "./routes/drops.js";
import { feedRoute } from "./routes/feed.js";
import { meRoute } from "./routes/me.js";
import { mediaRoute } from "./routes/media.js";
import { modulesRoute } from "./routes/modules.js";
import { postsRoute } from "./routes/posts.js";
import { reportsRoute } from "./routes/reports.js";
import { votesRoute } from "./routes/votes.js";

const app = new Hono<ApiEnv>();

const ALLOWED_ORIGINS = new Set([
  "http://localhost:3000",
  "http://localhost:3001",
  "https://bbhub.app",
  "https://www.bbhub.app",
  "https://admin.bbhub.app",
]);

app.use(
  "*",
  cors({
    origin: (origin) => {
      if (!origin) return "http://localhost:3000";
      if (
        ALLOWED_ORIGINS.has(origin) ||
        /^https?:\/\/(127\.0\.0\.1|192\.168\.|10\.)/.test(origin)
      ) {
        return origin;
      }
      return "https://bbhub.app";
    },
    credentials: true,
    allowMethods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "Cf-Access-Jwt-Assertion"],
  }),
);

app.use("*", sessionMiddleware);

app.get("/health", (c) => {
  return c.json({
    ok: true,
    service: "bbhub-api",
    timestamp: new Date().toISOString(),
  });
});

const routes = app
  .route("/auth", authRoute)
  .route("/campuses", campusesRoute)
  .route("/feed", feedRoute)
  .route("/posts", postsRoute)
  .route("/comments", commentsRoute)
  .route("/votes", votesRoute)
  .route("/reports", reportsRoute)
  .route("/media", mediaRoute)
  .route("/drops", dropsRoute)
  .route("/modules", modulesRoute)
  .route("/me", meRoute)
  .route("/admin", adminRoute);

app.notFound((c) => c.json({ error: "Route not found" }, 404));

app.onError((err, c) => {
  console.error("[api:error]", err);
  return c.json({ error: "Internal server error" }, 500);
});

export type AppType = typeof routes;
export { app };
