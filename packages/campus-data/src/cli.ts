import { closeDb } from "@bbhub/db";
import { type IngestOptions, runIngestion } from "./ingest.js";

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const source = (args.find((a) => a.startsWith("--source="))?.split("=")[1] ??
    "openalex") as IngestOptions["source"];
  const limit = Number(args.find((a) => a.startsWith("--limit="))?.split("=")[1] ?? "100");
  const aisheFile = args.find((a) => a.startsWith("--aishe-file="))?.split("=")[1];
  const rorFile = args.find((a) => a.startsWith("--ror-file="))?.split("=")[1];

  try {
    const res = await runIngestion({ source, dryRun, limit, aisheFile, rorFile });
    console.log(
      `[campus-data] ${dryRun ? "(DRY RUN) " : ""}new=${res.newCount} changed=${res.changedCount} conflicts=${res.conflictCount}`,
    );
  } finally {
    await closeDb();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
