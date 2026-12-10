import { decryptEmail, encryptEmail } from "@bbhub/auth";
import { type BbhubDb, schema } from "@bbhub/db";
import { inArray } from "drizzle-orm";
import { getSecrets } from "./dto.js";

let warnedMissingKey = false;

/**
 * Keeps the email an account signed in with, encrypted, for super admins.
 * Never blocks sign-in: a missing key or a database error is logged and skipped.
 */
export async function rememberSignInEmail(db: BbhubDb, userId: string, email: string) {
  const key = getSecrets().emailEncryptionKey;
  if (!key) {
    if (!warnedMissingKey) {
      console.warn("[user-emails] EMAIL_ENCRYPTION_KEY is not set; sign-in emails are not kept.");
      warnedMissingKey = true;
    }
    return;
  }
  try {
    const emailCiphertext = encryptEmail(email, userId, key);
    const now = new Date();
    await db
      .insert(schema.userEmails)
      .values({ userId, emailCiphertext, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: schema.userEmails.userId,
        set: { emailCiphertext, updatedAt: now },
      });
  } catch (err) {
    console.error("[user-emails] could not save the sign-in email", err);
  }
}

/** Decrypts the stored emails for these accounts. Accounts without one are left out. */
export async function readSignInEmails(
  db: BbhubDb,
  userIds: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const key = getSecrets().emailEncryptionKey;
  if (!key || userIds.length === 0) return out;
  const rows = await db
    .select()
    .from(schema.userEmails)
    .where(inArray(schema.userEmails.userId, userIds));
  for (const row of rows) {
    const email = decryptEmail(row.emailCiphertext, row.userId, key);
    if (email) out.set(row.userId, email);
  }
  return out;
}
