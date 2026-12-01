/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "packages-never-import-apps",
      severity: "error",
      from: { path: "^packages/" },
      to: { path: "^apps/" },
    },
    {
      name: "contracts-and-config-stay-pure",
      severity: "error",
      from: { path: "^packages/(?:contracts|config)/" },
      to: {
        path: "^packages/(?!(?:contracts|config)(?:/|$))|^@bbhub/(?!(?:contracts|config)$)",
      },
    },
    {
      name: "ranking-stays-pure-and-io-free",
      severity: "error",
      from: { path: "^packages/ranking/" },
      to: {
        path: "node_modules/(?:pg|postgres|drizzle-orm|ioredis|@upstash)",
      },
    },
    {
      name: "no-app-deep-imports",
      severity: "error",
      from: { path: "^apps/" },
      to: { path: "^packages/[^/]+/(?:src|dist)/" },
    },
    {
      name: "no-cross-package-deep-imports",
      severity: "error",
      from: { path: "^packages/([^/]+)/" },
      to: { path: "^packages/(?!$1(?:/|$))[^/]+/(?:src|dist)/" },
    },
    {
      name: "no-circular-dependencies",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    exclude: "(^|/)(node_modules|dist|\\.next|\\.open-next|\\.wrangler|coverage)(/|$)",
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      extensions: [".ts", ".tsx", ".d.ts", ".js", ".jsx", ".cjs", ".mjs", ".json"],
    },
  },
};
