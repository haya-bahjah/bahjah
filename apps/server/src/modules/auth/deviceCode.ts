import { randomBytes, randomInt } from 'crypto';
import { redis } from '../../db/redis';

// Signing a television in without typing on it.
//
// This is RFC 8628, the same flow YouTube and Netflix use on a TV: the set
// shows a code, the person confirms it on a device that has a keyboard, and
// the set polls until it is told whose account it now holds. A television has
// a remote, not a keyboard, and nobody should be spelling out an email
// address one arrow-press at a time.
//
// TWO CODES, AND THE DIFFERENCE IS THE WHOLE SECURITY MODEL
//
//   device_code  Long, opaque, and never shown to anybody. The television
//                keeps it and polls with it. Whoever holds it receives the
//                token, so it is 32 random bytes and never leaves the set.
//
//   user_code    Short, drawn on screen, and therefore public to the room --
//                and to anyone who photographs the screen. It can only be
//                used to *grant* access, never to collect it.
//
// That split is what stops the obvious attack. If the short code were enough
// to collect a token, anyone who could read a television across a cafe could
// walk away with its session.
//
// WHY APPROVAL IS A DELIBERATE TAP AND NOT AUTOMATIC
//
// It is tempting to let scanning the QR sign the set in with no further
// action, since scanning seems to prove you are standing in front of it. It
// does not. An attacker can photograph their own television's QR and send
// the picture to you; a scan that acted on its own would silently bind YOUR
// account -- and your subscription, and your game history -- to THEIR set in
// their house. The confirmation screen is what makes that visible, so
// somebody who did not just walk up to a television can decline.
//
// WHY A MISSING RECORD READS AS EXPIRED
//
// pollDeviceAuthorization cannot tell "this code ran out" from "this code
// was never issued", and deliberately does not try. Answering differently
// would turn the endpoint into an oracle for probing which device codes
// exist.

// Ten minutes. Long enough to find your phone, short enough that a set left
// on a sign-in screen is not polling the server all evening.
export const DEVICE_CODE_TTL_SECONDS = 600;
// What the television is told to wait between polls. Polling faster than
// this earns a slow_down rather than an answer.
export const DEVICE_POLL_INTERVAL_SECONDS = 5;

const DEVICE_CODE_BYTES = 32;
const USER_CODE_LENGTH = 8;
// The room-code alphabet: letters only, no I and no O, because these are
// read off a screen across a room and copied by hand. Unlike room codes,
// every character here comes from crypto.randomInt rather than Math.random
// -- a predictable user code would let somebody enumerate the sign-ins
// currently waiting for approval.
const USER_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export type DeviceAuthStatus = 'pending' | 'approved' | 'denied';

interface DeviceAuthRecord {
  userCode: string;
  status: DeviceAuthStatus;
  userId?: string;
  // Epoch milliseconds of the last poll, so a set polling faster than the
  // interval it was given can be told to back off.
  lastPolledAt?: number;
}

const recordKey = (deviceCode: string) => `bahjah:device-auth:${deviceCode}`;
const indexKey = (userCode: string) => `bahjah:device-auth-code:${userCode}`;

// Codes arrive typed, pasted, or read aloud, so anything that is not part of
// one is stripped rather than rejected: a hyphen the person copied from the
// screen, a space, a stray newline.
export function normalizeUserCode(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase();
}

// ABCDEFGH -> ABCD-EFGH. Only for display; everything stored and compared
// uses the bare form.
export function formatUserCode(code: string): string {
  return code.length === USER_CODE_LENGTH ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

function randomUserCode(): string {
  let out = '';
  for (let i = 0; i < USER_CODE_LENGTH; i++) {
    out += USER_CODE_ALPHABET[randomInt(USER_CODE_ALPHABET.length)];
  }
  return out;
}

async function readRecord(deviceCode: string): Promise<DeviceAuthRecord | null> {
  const raw = await redis.get(recordKey(deviceCode));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DeviceAuthRecord;
  } catch {
    return null;
  }
}

// Writes the record back without extending its life. The expiry is the whole
// point of the flow, so an approval must not quietly reset the clock: the
// remaining time is read and re-applied rather than using a fresh TTL.
async function writeRecordKeepingTtl(deviceCode: string, record: DeviceAuthRecord): Promise<void> {
  const remaining = await redis.pttl(recordKey(deviceCode));
  if (remaining <= 0) return;
  await redis.set(recordKey(deviceCode), JSON.stringify(record), 'PX', remaining);
}

export interface DeviceAuthorizationStart {
  deviceCode: string;
  userCode: string;
  expiresInSeconds: number;
  intervalSeconds: number;
}

export async function startDeviceAuthorization(): Promise<DeviceAuthorizationStart> {
  const deviceCode = randomBytes(DEVICE_CODE_BYTES).toString('base64url');

  // A collision would hand two televisions the same short code, so the
  // second one's owner could approve the first one's sign-in. Vanishingly
  // unlikely at 24^8 against the handful live at any moment, but the retry
  // costs nothing and the failure would be baffling.
  let userCode = '';
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = randomUserCode();
    const won = await redis.set(indexKey(candidate), deviceCode, 'EX', DEVICE_CODE_TTL_SECONDS, 'NX');
    if (won) {
      userCode = candidate;
      break;
    }
  }
  if (!userCode) throw new Error('Could not allocate a device user code after 10 attempts.');

  const record: DeviceAuthRecord = { userCode, status: 'pending' };
  await redis.set(recordKey(deviceCode), JSON.stringify(record), 'EX', DEVICE_CODE_TTL_SECONDS);

  return {
    deviceCode,
    userCode,
    expiresInSeconds: DEVICE_CODE_TTL_SECONDS,
    intervalSeconds: DEVICE_POLL_INTERVAL_SECONDS,
  };
}

export type DevicePollResult =
  | { status: 'pending' }
  | { status: 'slow_down' }
  | { status: 'denied' }
  | { status: 'expired' }
  | { status: 'approved'; userId: string };

export async function pollDeviceAuthorization(deviceCode: string): Promise<DevicePollResult> {
  const record = await readRecord(deviceCode);
  if (!record) return { status: 'expired' };

  if (record.status === 'denied') {
    await forget(deviceCode, record.userCode);
    return { status: 'denied' };
  }

  if (record.status === 'approved' && record.userId) {
    // Single use: the token is handed over once, and the codes die with it.
    // Leaving them alive would let anyone who later obtained the device code
    // mint a second session on the same account.
    await forget(deviceCode, record.userCode);
    return { status: 'approved', userId: record.userId };
  }

  // Still waiting. Enforce the interval the set was given at the start.
  const now = Date.now();
  const tooSoon =
    record.lastPolledAt !== undefined &&
    now - record.lastPolledAt < DEVICE_POLL_INTERVAL_SECONDS * 1000;
  // Stamped even when answering slow_down, so a set that ignores the advice
  // keeps getting it rather than slipping through on the next tick.
  await writeRecordKeepingTtl(deviceCode, { ...record, lastPolledAt: now });
  return tooSoon ? { status: 'slow_down' } : { status: 'pending' };
}

async function forget(deviceCode: string, userCode: string): Promise<void> {
  await redis.del(recordKey(deviceCode), indexKey(userCode));
}

export type DeviceDecisionResult = 'ok' | 'unknown' | 'already-decided';

async function decide(
  userCode: string,
  status: Extract<DeviceAuthStatus, 'approved' | 'denied'>,
  userId: string | undefined
): Promise<DeviceDecisionResult> {
  const code = normalizeUserCode(userCode);
  if (!code) return 'unknown';
  const deviceCode = await redis.get(indexKey(code));
  if (!deviceCode) return 'unknown';
  const record = await readRecord(deviceCode);
  if (!record) return 'unknown';
  // Approving twice must not rebind a set to a second account, and a set
  // that was already denied must not be revived.
  if (record.status !== 'pending') return 'already-decided';
  await writeRecordKeepingTtl(deviceCode, { ...record, status, ...(userId ? { userId } : {}) });
  return 'ok';
}

export function approveDeviceAuthorization(userCode: string, userId: string) {
  return decide(userCode, 'approved', userId);
}

export function denyDeviceAuthorization(userCode: string) {
  return decide(userCode, 'denied', undefined);
}

// What the confirmation page needs to know before it offers a button: is
// this code real and still waiting. Deliberately returns nothing else --
// never the device code, which would defeat the split above.
export async function peekDeviceAuthorization(
  userCode: string
): Promise<{ status: DeviceAuthStatus } | null> {
  const code = normalizeUserCode(userCode);
  if (!code) return null;
  const deviceCode = await redis.get(indexKey(code));
  if (!deviceCode) return null;
  const record = await readRecord(deviceCode);
  return record ? { status: record.status } : null;
}
