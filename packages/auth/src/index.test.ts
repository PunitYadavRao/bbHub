import { describe, expect, it } from "vitest";
import {
  canModerateCampus,
  computeEmailHmac,
  constantTimeEqualHex,
  decryptEmail,
  devEmailEncryptionKey,
  domainMatchesAllowed,
  encryptEmail,
  extractEmailDomain,
  generateCandidateHandles,
  generateOtpCode,
  getRegistrableDomain,
  hashOtpCode,
  isBlockedPersonalOrDisposableDomain,
  parseEmailEncryptionKey,
  threadAlias,
  validateHandleFormat,
} from "./index.js";

describe("@bbhub/auth", () => {
  it("computes deterministic email HMAC and verifies OTP hashes in constant time", () => {
    const pepper = "test-pepper-123";
    const hmac = computeEmailHmac(" Student@IITD.ac.in ", pepper);
    expect(hmac).toBe(computeEmailHmac("student@iitd.ac.in", pepper));

    const code = generateOtpCode();
    expect(code).toMatch(/^\d{6}$/);
    const hash = hashOtpCode(code, hmac, pepper);
    expect(constantTimeEqualHex(hash, hashOtpCode(code, hmac, pepper))).toBe(true);
    expect(constantTimeEqualHex(hash, hashOtpCode("000000", hmac, pepper))).toBe(false);
  });

  it("encrypts sign-in emails so only the right key and account can read them", () => {
    const key = devEmailEncryptionKey();
    const userId = "0190f0e0-0000-7000-8000-000000000001";
    const sealed = encryptEmail(" Student@Rishihood.edu.in ", userId, key);
    expect(sealed).not.toContain("rishihood");
    expect(sealed).not.toBe(encryptEmail("student@rishihood.edu.in", userId, key));
    expect(decryptEmail(sealed, userId, key)).toBe("student@rishihood.edu.in");
    expect(decryptEmail(sealed, "0190f0e0-0000-7000-8000-000000000002", key)).toBeNull();
    expect(decryptEmail(sealed, userId, Buffer.alloc(32, 7))).toBeNull();
    expect(decryptEmail("garbage", userId, key)).toBeNull();

    expect(parseEmailEncryptionKey(Buffer.alloc(32, 1).toString("base64"))?.length).toBe(32);
    expect(parseEmailEncryptionKey("too-short")).toBeNull();
    expect(parseEmailEncryptionKey(undefined)).toBeNull();
  });

  it("generates stable per-thread aliases that cannot be linked across threads", () => {
    const a1 = threadAlias("user-1", "post-1", "secret");
    const a2 = threadAlias("user-1", "post-1", "secret");
    const b1 = threadAlias("user-1", "post-2", "secret");
    expect(a1).toBe(a2);
    expect(a1).not.toBe(b1);
    expect(a1).toMatch(/^[A-Za-z]+ [A-Za-z]+ \d{1,2}$/);
  });

  it("enforces handle rules and blocks personal/disposable domains", () => {
    expect(validateHandleFormat("blue_owl_7").valid).toBe(true);
    expect(validateHandleFormat("admin").valid).toBe(false);
    expect(validateHandleFormat("ab").valid).toBe(false);
    expect(generateCandidateHandles(3)).toHaveLength(3);

    expect(extractEmailDomain("a@cs.mit.edu")).toBe("cs.mit.edu");
    expect(getRegistrableDomain("cs.mit.edu")).toBe("mit.edu");
    expect(isBlockedPersonalOrDisposableDomain("gmail.com")).toBe(true);
    expect(isBlockedPersonalOrDisposableDomain("mailinator.com")).toBe(true);
    expect(isBlockedPersonalOrDisposableDomain("iitd.ac.in")).toBe(false);
    expect(domainMatchesAllowed("nst.rishihood.edu.in", "rishihood.edu.in")).toBe(true);
  });

  it("enforces campus moderation scopes", () => {
    expect(canModerateCampus({ role: "staff" }, "c1")).toBe(true);
    expect(canModerateCampus({ role: "campus_mod", modCampusIds: ["c1"] }, "c1")).toBe(true);
    expect(canModerateCampus({ role: "campus_mod", modCampusIds: ["c1"] }, "c2")).toBe(false);
  });
});
