/**
 * Retrieval of a Clerk user's Google OAuth access token, via the Clerk
 * Backend SDK.
 *
 * THIS IS THE ONE CANONICAL WAY TO FETCH A USER'S GOOGLE TOKEN IN THIS APP.
 * Do not re-implement this call elsewhere (e.g. for thumbnail CTR tracking)
 * — import `getGoogleAccessToken` from here instead. Verified against the
 * installed versions (@clerk/nextjs 7.5.14, @clerk/backend 3.11.1):
 *   - `clerkClient` (from "@clerk/nextjs/server") is `() => Promise<ClerkClient>`
 *     — it MUST be awaited: `const client = await clerkClient();`.
 *   - `client.users.getUserOauthAccessToken(userId, provider)` returns
 *     `Promise<PaginatedResourceResponse<OauthAccessToken[]>>`. The
 *     non-deprecated `provider` value is the bare name (`"google"`), NOT the
 *     legacy `"oauth_google"`-prefixed form.
 *   - The `data` array is empty (not an error/throw) when the user has never
 *     completed Google OAuth, or Clerk has no token on file right now — both
 *     are normal, expected states.
 */
import { clerkClient } from "@clerk/nextjs/server";

export interface GoogleOauthToken {
  token: string;
  scopes: string[];
}

/**
 * Fetches the current Google OAuth access token for a Clerk user. Returns
 * `null` (never throws for the "no token" case) when the user hasn't
 * connected Google, or Clerk doesn't have a token on file for them — callers
 * MUST treat this as a normal state (e.g. show a "reconnect" prompt), not a
 * crash.
 */
export async function getGoogleAccessToken(clerkUserId: string): Promise<GoogleOauthToken | null> {
  const client = await clerkClient();
  const { data } = await client.users.getUserOauthAccessToken(clerkUserId, "google");
  const token = data[0];
  if (!token?.token) {
    return null;
  }
  return { token: token.token, scopes: token.scopes ?? [] };
}
