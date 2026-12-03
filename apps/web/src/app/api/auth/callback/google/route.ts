/**
 * Google's OAuth client lists this URL (the old app's callback) as its redirect URI.
 * Hand the browser straight to the API, which checks the code and sets the session cookie.
 */
export function GET(request: Request) {
  const { search } = new URL(request.url);
  const api = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/+$/, "");
  return Response.redirect(`${api}/auth/google/callback${search}`, 302);
}
