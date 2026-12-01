// Run: npx tsx lib/alias.test.ts
import assert from "node:assert/strict";
import { threadAlias } from "./alias";
import { hasBlockedWord } from "./handle-rules";

const a = threadAlias("token-a", "post-1", "secret");
assert.equal(a, threadAlias("token-a", "post-1", "secret"), "stable inside a thread");
assert.notEqual(a, threadAlias("token-a", "post-2", "secret"), "fresh in another thread");
assert.notEqual(a, threadAlias("token-b", "post-1", "secret"), "differs between students");
assert.match(a, /^\w+ \w+ \d{1,2}$/);

assert.ok(hasBlockedWord("what the FUCK"));
assert.ok(!hasBlockedWord("BC block, grape juice and a Scunthorpe classic"));
console.log("ok");
