import { describe, expect, it } from "vitest";
import { createPostInputSchema, pickHandleInputSchema, sendOtpInputSchema } from "./index.js";

describe("@bbhub/contracts", () => {
  it("validates handle rules and otp codes", () => {
    expect(pickHandleInputSchema.safeParse({ handle: "blue_owl_7" }).success).toBe(true);
    expect(pickHandleInputSchema.safeParse({ handle: "ab" }).success).toBe(false);
    expect(pickHandleInputSchema.safeParse({ handle: "bad-handle" }).success).toBe(false);
    expect(sendOtpInputSchema.safeParse({ email: "student@iitd.ac.in" }).success).toBe(true);
  });

  it("enforces post body and media count bounds", () => {
    const valid = createPostInputSchema.safeParse({
      campusId: "01937f54-0000-7000-8000-000000000001",
      body: "Mess paneer was unexpectedly good today.",
      idempotencyKey: "idem-12345678",
    });
    expect(valid.success).toBe(true);

    const tooManyImages = createPostInputSchema.safeParse({
      campusId: "01937f54-0000-7000-8000-000000000001",
      body: "test",
      mediaIds: [
        "01937f54-0000-7000-8000-000000000001",
        "01937f54-0000-7000-8000-000000000002",
        "01937f54-0000-7000-8000-000000000003",
        "01937f54-0000-7000-8000-000000000004",
        "01937f54-0000-7000-8000-000000000005",
      ],
      idempotencyKey: "idem-12345678",
    });
    expect(tooManyImages.success).toBe(false);
  });
});
