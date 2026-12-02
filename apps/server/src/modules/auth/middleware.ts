import type { RequestHandler } from 'express';
import { verifyAuthTokenWithExpiry } from './jwt';
import './types';

export const requireAuth: RequestHandler = (req, res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in required.' } });
    return;
  }
  try {
    // Same check as before; the extra fields let /me renew a long-lived
    // session without re-parsing the header there.
    const verified = verifyAuthTokenWithExpiry(token);
    req.userId = verified.sub;
    req.tokenExpiresAt = verified.expiresAt;
    req.tokenRenewUntil = verified.renewUntil;
    next();
  } catch {
    res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Session expired, sign in again.' } });
  }
};
