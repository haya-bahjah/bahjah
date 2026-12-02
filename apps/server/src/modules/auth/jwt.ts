import jwt from 'jsonwebtoken';
import { env } from '../../config/env';

export interface AuthTokenPayload {
  sub: string;
  // Renewal limit, in epoch SECONDS: the furthest out this session may ever
  // be pushed. See renewAccountToken below for why a sliding window needs a
  // hard stop. Absent on every token minted before this existed.
  rl?: number;
}

// Thirty days, as before. What changes is that it can now slide: see
// renewAccountToken.
const ACCOUNT_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

// How long a session may keep sliding before the person has to sign in
// again, whatever they do. Six months.
//
// This exists because of a gap this codebase has not closed: there is no
// token denylist, so "sign out everywhere" and a stolen television cannot be
// honoured. A plain thirty-day expiry at least bounded that at thirty days.
// Renewal without a ceiling would make a leaked token valid forever, which
// is a worse position than the one being improved on -- so the window slides
// up to here and no further.
//
// Six months rather than one is a judgement about where the pain lands: a
// television in a living room re-signing in twice a year is a minor
// annoyance, monthly is a support burden. It is a dial, not a law.
const ACCOUNT_SESSION_MAX_SECONDS = 180 * 24 * 60 * 60;

// How close to expiry a token has to be before it is worth replacing. Seven
// days: a television used at all in any given week never sees a logged-out
// screen, while one left off for a month lapses exactly as it does today.
export const ACCOUNT_TOKEN_RENEW_WITHIN_MS = 7 * 24 * 60 * 60 * 1000;

// `renewUntil` is carried forward from the token being replaced, so renewing
// never moves the ceiling. Omitted on a fresh sign-in, which starts the
// clock.
export function signAuthToken(userId: string, renewUntil?: number): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const limit = renewUntil ?? nowSeconds + ACCOUNT_SESSION_MAX_SECONDS;
  // Never past the ceiling, even if the usual thirty days would reach beyond
  // it -- the last token of a session is a short one.
  const expiresIn = Math.min(ACCOUNT_TOKEN_TTL_SECONDS, limit - nowSeconds);
  const payload: AuthTokenPayload = { sub: userId, rl: limit };
  return jwt.sign(payload, env.jwtSecret, { expiresIn });
}

// Whether a still-valid account token is close enough to expiry to be worth
// replacing. Kept separate from the minting below so the decision can be
// tested without reading a clock out of a signature.
export function shouldRenewAccountToken(expiresAt: number | null, now = Date.now()): boolean {
  if (expiresAt === null) return false;
  return expiresAt - now <= ACCOUNT_TOKEN_RENEW_WITHIN_MS;
}

// A replacement token for a session that is still inside its ceiling, or
// null when it has run out of rope and the person must sign in again.
//
// A token with no `rl` claim predates this and is adopted into the scheme
// rather than refused: it is given a fresh ceiling, so existing sessions
// roll over quietly instead of every signed-in visitor being logged out by
// the deploy that ships this.
// Takes no injected clock on purpose: signAuthToken reads the real one, and
// a second notion of "now" in here would only be able to disagree with it.
// The part worth testing in isolation is shouldRenewAccountToken above; this
// is verified by reading the claims off what it returns.
export function renewAccountToken(userId: string, renewUntil: number | null): string | null {
  if (renewUntil === null) return signAuthToken(userId);
  if (Math.floor(Date.now() / 1000) >= renewUntil) return null;
  return signAuthToken(userId, renewUntil);
}

// Guests get a short-lived token instead of the 30-day one real accounts
// get, so a QR/code join naturally "resets" (re-prompts for name + avatar)
// after 6 hours instead of staying signed in indefinitely.
export function signGuestToken(userId: string): string {
  const payload: AuthTokenPayload = { sub: userId };
  return jwt.sign(payload, env.jwtSecret, { expiresIn: '6h' });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  return jwt.verify(token, env.jwtSecret) as AuthTokenPayload;
}

export interface VerifiedAuthToken extends AuthTokenPayload {
  // When this token stops being accepted, in epoch milliseconds, or null
  // for one minted without an expiry.
  expiresAt: number | null;
  // The session's ceiling, in epoch seconds, or null for a token minted
  // before renewal existed. Carried forward by renewAccountToken.
  renewUntil: number | null;
}

// Same check as verifyAuthToken, and additionally reports when the token
// runs out. The socket layer needs that: it renews a guest's token while
// they are still playing rather than letting the handshake fail mid-game.
export function verifyAuthTokenWithExpiry(token: string): VerifiedAuthToken {
  const payload = jwt.verify(token, env.jwtSecret) as AuthTokenPayload & { exp?: number };
  return {
    sub: payload.sub,
    expiresAt: typeof payload.exp === 'number' ? payload.exp * 1000 : null,
    renewUntil: typeof payload.rl === 'number' ? payload.rl : null,
  };
}

// True only for a token that was properly signed but has run out, as
// opposed to one that is malformed, forged or signed with another secret.
// The difference matters to the client: an expired token is worth replacing
// and retrying, a bad one never will be.
export function isTokenExpiredError(err: unknown): boolean {
  return err instanceof jwt.TokenExpiredError;
}

// A session for somebody who opened the admin pages with the shared
// passphrase rather than with a Bahjah account.
//
// Carries no `sub`, and a scope of its own, so it can never be mistaken for a
// user: requireAuth reads `sub` and would reject it, and nothing that expects
// a signed-in person can be fooled by one. It is short-lived on purpose --
// hours, not the thirty days a real account gets -- because a shared secret's
// blast radius is however long the tokens it minted stay valid.
const ADMIN_PORTAL_SCOPE = 'admin_portal';
const ADMIN_PORTAL_TTL = '12h';

export function signAdminPortalToken(): string {
  return jwt.sign({ scope: ADMIN_PORTAL_SCOPE }, env.jwtSecret, { expiresIn: ADMIN_PORTAL_TTL });
}

// True only for a live, correctly-signed portal token. Anything else --
// expired, tampered with, or simply a normal user token -- is false rather
// than an exception, because the caller's next move is to try the account
// path instead.
export function isAdminPortalToken(token: string): boolean {
  try {
    const payload = jwt.verify(token, env.jwtSecret) as { scope?: string };
    return payload.scope === ADMIN_PORTAL_SCOPE;
  } catch {
    return false;
  }
}
