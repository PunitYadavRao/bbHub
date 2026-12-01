import { betterAuth } from "better-auth";
import { admin, emailOTP, username } from "better-auth/plugins";

export type BetterAuthFactoryOptions = {
  secret: string;
  baseURL: string;
  database?: unknown;
  sendVerificationOTP?: (data: { email: string; otp: string; type: string }) => Promise<void>;
  googleClientId?: string;
  googleClientSecret?: string;
};

export type BetterAuthInstance = {
  handler: (request: Request) => Promise<Response>;
  api: Record<string, unknown>;
};

/**
 * Better Auth instance factory configured with:
 * - emailOTP (6-digit codes, 10-min TTL, 5 tries)
 * - username (3-20 chars optional public handle)
 * - admin roles (`super_admin`, `staff`, `data_editor`, `campus_mod`, `user`)
 * - optional Google Workspace hosted-domain (`hd`) one-tap provider
 */
export function createBetterAuthInstance(options: BetterAuthFactoryOptions): BetterAuthInstance {
  return betterAuth({
    secret: options.secret,
    baseURL: options.baseURL,
    ...(options.database ? { database: options.database as never } : {}),
    socialProviders:
      options.googleClientId && options.googleClientSecret
        ? {
            google: {
              clientId: options.googleClientId,
              clientSecret: options.googleClientSecret,
              hd: "*",
              prompt: "select_account",
            },
          }
        : {},
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 5,
        async sendVerificationOTP(data) {
          if (options.sendVerificationOTP) {
            await options.sendVerificationOTP(data);
          }
        },
      }),
      username({
        minUsernameLength: 3,
        maxUsernameLength: 20,
      }),
      admin({
        defaultRole: "user",
        adminRoles: ["super_admin", "staff"],
      }),
    ],
  }) as unknown as BetterAuthInstance;
}

/**
 * Verifies a Google Workspace `id_token` via Google's tokeninfo endpoint and returns
 * email + hosted domain (`hd`) strictly in memory (caller hashes email via `computeEmailHmac`).
 */
export async function verifyGoogleWorkspaceToken(idToken: string): Promise<{
  email: string;
  hostedDomain: string;
} | null> {
  const res = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    email?: string;
    email_verified?: string | boolean;
    hd?: string;
  };
  if (!data.email || (data.email_verified !== true && data.email_verified !== "true")) {
    return null;
  }
  const domain = data.hd ?? data.email.split("@")[1] ?? "";
  if (!domain) return null;
  return { email: data.email.toLowerCase(), hostedDomain: domain.toLowerCase() };
}
