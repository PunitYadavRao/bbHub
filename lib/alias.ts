import { createHmac } from "node:crypto";
import { ADJECTIVES, NOUNS } from "./handles";

/**
 * A reply alias like "Blue Lantern 7": stable inside one thread, different in every other.
 * Keyed with the server secret, so nobody can link a student across threads.
 */
export function threadAlias(authorToken: string, postId: string, secret: string): string {
  const hash = createHmac("sha256", secret).update(`${postId}:${authorToken}`).digest();
  const adjective = ADJECTIVES[hash.readUInt16BE(0) % ADJECTIVES.length];
  const noun = NOUNS[hash.readUInt16BE(2) % NOUNS.length];
  return `${adjective} ${noun} ${(hash[4] % 99) + 1}`;
}
