import rateLimit from 'express-rate-limit';
import type { Request } from 'express';
// Brings the `userId` augmentation on Express.Request into scope for the
// promo limiter's key.
import '../modules/auth/types';

function tooManyRequestsHandler(_req: unknown, res: import('express').Response) {
  res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests — please slow down and try again shortly.' } });
}

// A note that applies to everything in this file.
//
// These limits are keyed on the client IP (express-rate-limit's default, and
// correct here because index.ts sets `trust proxy`, so req.ip is the real
// client rather than Render's load balancer). For a party game that makes one
// IP mean something unusual: **everybody in the room is behind it**. Twenty
// friends at a house, or fifty at a venue, share a single public address, and
// a limit written for "one person" throttles the whole party.
//
// So the limits below are split by what they are actually protecting:
//
//   * Guessing a secret (a password, a promo code) is limited per ACCOUNT,
//     because that is the thing being attacked, and a crowd on one WiFi is
//     not an attack.
//   * Burning server resources is limited per IP, generously enough that a
//     full room never trips it.
//
// The largest room cap is trivia's, at 150 players (packages/shared/src/games.ts),
// so "a full room" means a hundred and fifty phones, plus their reconnects.

// Signing up or signing in, per address. This one exists to stop a script
// burning CPU: every attempt costs a bcrypt comparison, which is deliberately
// expensive, so an unbounded endpoint is a cheap way to exhaust a small
// instance. Set well above a venue full of people arriving at once -- which
// now means a 150-player trivia room on one venue WiFi, so this sits well
// clear of that rather than at the old hundred, which such a room would have
// walked straight into.
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler,
});

// Brute force, per account. Stacked on top of authRateLimit for the sign-in
// route only: twenty wrong passwords for one email in fifteen minutes is an
// attack whatever address they come from, while thirty different people
// signing in from one house is a Friday night.
//
// Keyed on the email in the body rather than the IP, so there is no address
// in the key and nothing for IPv6 normalisation to get wrong. A request with
// no email in it falls into one shared bucket, which is fine -- it cannot
// succeed anyway.
export const signinAccountRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler,
  keyGenerator: (req: Request) => {
    const email = (req.body as { email?: unknown } | undefined)?.email;
    return typeof email === 'string' && email.trim() ? `email:${email.trim().toLowerCase()}` : 'email:none';
  },
});

// Room creation: a real host might make a few rooms a night; this stops a
// script from flooding the rooms table.
export const createRoomRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler,
});

// Contact form: unauthenticated and it sends real email, so it is the most
// attractive endpoint on the server to abuse. A person with a genuine
// question sends one message, maybe two; anything past a handful an hour
// from one address is a script. Left per-IP and tight: nobody is at a party
// filling in the contact form.
export const contactRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler,
});

// Forgotten passwords. Each request sends a real email to an address the
// requester chose, so an unthrottled endpoint is a way to use this server to
// spam a stranger's inbox. Per-IP and tight on purpose: a room full of people
// does not forget its passwords simultaneously.
export const passwordResetRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler,
});

// Promo redemption. This is the one endpoint where guessing a short string
// pays, so it needs a limit -- but keyed per ACCOUNT, not per address. Keyed
// per IP it meant only ten people at a party could ever redeem a code the
// party was given, and the eleventh was told to slow down for an hour.
//
// requireAuth runs before this on the route, so req.userId is always set by
// the time the key is built.
export const promoRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler,
  keyGenerator: (req: Request) => `user:${req.userId ?? 'anon'}`,
});

// The admin portal's passphrase. One shared secret with no account behind it
// is the most guessable thing on the server, and unlike a password reset
// there is no email round trip to slow an attacker down -- so this is the
// tightest limit here by a wide margin. A person who knows the passphrase
// types it once.
export const adminPortalRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler,
});

// Guest join: anonymous, creates a User row and issues a short-lived token.
//
// This was twenty per fifteen minutes per address, which is smaller than a
// single room. A twenty-five person party on one WiFi hit the wall at person
// twenty-one and the rest simply could not join -- the exact scenario the
// product is for. Sized instead for the largest room the platform allows --
// trivia's hundred and fifty -- plus the reconnects a room that size really
// produces.
//
// The cost of the higher ceiling is that one address can create more junk
// guest accounts per hour. That is the right trade for a party game, but it
// does mean guest rows accumulate; a sweep of guest accounts with no recent
// membership is worth adding before this matters.
export const guestJoinRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 400,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler,
});

// --- Signing a television in (RFC 8628, see auth/deviceCode.ts) -----------

// Asking for a device code: unauthenticated, and each call writes two Redis
// keys. A household has a television or two and a venue a handful, so this
// is generous enough never to be felt and low enough that a script cannot
// fill Redis with pending sign-ins.
export const deviceCodeRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler,
});

// Polling for the token. Per address and deliberately loose, because the real
// pacing is per device code inside pollDeviceAuthorization: a set that polls
// faster than its stated interval is answered slow_down. This limit is only a
// floor under that, so a script cannot spin the endpoint with invented codes.
//
// Sized well clear of honest use: one television polling every five seconds
// for its full ten-minute life is 120 requests, and several sets behind one
// address still fit.
export const devicePollRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler,
});

// Approving or declining a television, keyed per ACCOUNT rather than per
// address, like the sign-in limiter above and for the same reason: the
// people approving sets at a venue are all behind one WiFi, and the thing
// being guarded is the short code, not the network.
//
// Tight, because this is the one endpoint where guessing pays. A short code
// is eight letters and an attacker who finds a live one can bind their own
// account to a stranger's television. Somebody signing in their own set does
// this once, so twenty attempts in a quarter of an hour is already well past
// honest use. Requires requireAuth to have run first, which is what puts
// req.userId in reach.
export const deviceApproveRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler,
  keyGenerator: (req: Request) => `device-approve:${req.userId ?? 'anonymous'}`,
});

// Client error reports (diagnostics/routes.ts). Unauthenticated by design,
// and every accepted report writes a line to the log -- which costs money and
// buries real reports if abused. Per address, and tight: a genuinely broken
// client reports a handful of distinct faults, not hundreds. A set stuck in a
// crash loop will have its reports dropped after thirty, by which point the
// first thirty have already said everything the thirty-first would.
export const clientErrorRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequestsHandler,
});
