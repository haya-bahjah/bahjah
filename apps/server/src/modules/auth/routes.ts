import { Router } from 'express';
import {
  authRateLimit,
  deviceApproveRateLimit,
  deviceCodeRateLimit,
  devicePollRateLimit,
  passwordResetRateLimit,
  signinAccountRateLimit,
} from '../../middleware/rateLimit';
import {
  approveDeviceAuthorization,
  denyDeviceAuthorization,
  formatUserCode,
  normalizeUserCode,
  peekDeviceAuthorization,
  pollDeviceAuthorization,
  startDeviceAuthorization,
} from './deviceCode';
import { renewAccountToken, shouldRenewAccountToken, signAuthToken } from './jwt';
import { requireAuth } from './middleware';
import {
  AuthError,
  changePassword,
  deleteAccount,
  getUserById,
  requestPasswordReset,
  resetPassword,
  signin,
  signup,
  updateAvatar,
  updateProfile,
} from './service';
import {
  avatarSchema,
  changePasswordSchema,
  deleteAccountSchema,
  deviceDecisionSchema,
  deviceTokenSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  signinSchema,
  signupSchema,
  updateProfileSchema,
} from './validation';

export const authRouter = Router();

authRouter.post('/signup', authRateLimit, async (req, res, next) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input.' },
    });
    return;
  }
  try {
    const user = await signup(parsed.data);
    const token = signAuthToken(user.id);
    res.status(201).json({ token, user });
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    next(err);
  }
});

// Two limiters, deliberately. authRateLimit is per address and generous
// enough that a house full of people signing in at once is not throttled;
// signinAccountRateLimit is per email and tight, because twenty wrong
// passwords for one account is an attack wherever it comes from.
authRouter.post('/signin', authRateLimit, signinAccountRateLimit, async (req, res, next) => {
  const parsed = signinSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input.' },
    });
    return;
  }
  try {
    const user = await signin(parsed.data);
    const token = signAuthToken(user.id);
    res.json({ token, user });
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    next(err);
  }
});

// Step one of a reset: send the link.
//
// Answers exactly the same way whether or not the address is registered, and
// whether or not the mail actually went out. Anything else turns this into a
// way to ask the server which addresses have accounts -- and a reset form
// that says "no such user" is the cheapest account-enumeration tool there is.
// Failures are logged server-side instead, which is where somebody who can
// fix them will look.
authRouter.post('/forgot-password', passwordResetRateLimit, async (req, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  const same = () =>
    res.json({
      ok: true,
      message: 'If that email has an account, a reset link is on its way.',
    });
  if (!parsed.success) {
    // Even a malformed address gets the same answer: "that is not an email"
    // is fine to say, but it should not be said by a different code path
    // with different timing.
    same();
    return;
  }
  try {
    const origin = `${req.protocol}://${req.get('host')}`;
    const { sent } = await requestPasswordReset(parsed.data.email, origin);
    if (!sent) {
      console.log(`Password reset requested for an address with no resettable account.`);
    }
  } catch (err) {
    // A mail provider being down must not tell the caller whether the
    // address exists either.
    console.error('Password reset email failed', err);
  }
  same();
});

// Step two: spend the link. Returns a session, so following the link and
// choosing a password leaves you signed in rather than at a login form.
authRouter.post('/reset-password', passwordResetRateLimit, async (req, res, next) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input.' },
    });
    return;
  }
  try {
    const user = await resetPassword(parsed.data.token, parsed.data.password);
    if (!user) {
      res.status(400).json({ error: { code: 'INVALID_RESET_TOKEN', message: 'That reset link is invalid or has expired.' } });
      return;
    }
    res.json({ token: signAuthToken(user.id), user });
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await getUserById(req.userId!);
    if (!user) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found.' } });
      return;
    }
    // A television may sit on its home screen for weeks without ever opening
    // a socket, so the socket's renewal would never reach it. This is the
    // call every client makes on startup, which makes it the other place a
    // session can be kept alive. Guests are left alone: theirs is renewed
    // while they are actually playing, which is the whole point of the
    // six-hour rule.
    const renewed =
      !user.isGuest && shouldRenewAccountToken(req.tokenExpiresAt ?? null)
        ? renewAccountToken(req.userId!, req.tokenRenewUntil ?? null)
        : null;
    res.json({ user, ...(renewed ? { token: renewed } : {}) });
  } catch (err) {
    next(err);
  }
});

authRouter.patch('/me/avatar', requireAuth, async (req, res, next) => {
  const parsed = avatarSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input.' },
    });
    return;
  }
  try {
    const user = await updateAvatar(req.userId!, parsed.data.avatar);
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

authRouter.patch('/me/profile', requireAuth, async (req, res, next) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input.' },
    });
    return;
  }
  try {
    const user = await updateProfile(req.userId!, parsed.data);
    res.json({ user });
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    next(err);
  }
});

authRouter.patch('/me/password', requireAuth, async (req, res, next) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input.' },
    });
    return;
  }
  try {
    await changePassword(req.userId!, parsed.data);
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    next(err);
  }
});

authRouter.delete('/me', requireAuth, async (req, res, next) => {
  const parsed = deleteAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input.' },
    });
    return;
  }
  try {
    await deleteAccount(req.userId!, parsed.data.password);
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    next(err);
  }
});

// --- Signing a television in ----------------------------------------------
//
// The flow and its reasoning live in auth/deviceCode.ts. In short: the set
// asks for a code, shows it, and polls; a phone that is already signed in
// confirms it. Nothing is ever typed on the television.

// Step one, from the television. Unauthenticated by nature -- the whole
// point is that this set has no account yet.
authRouter.post('/device/code', deviceCodeRateLimit, async (_req, res, next) => {
  try {
    const started = await startDeviceAuthorization();
    // Built from the request rather than from WEB_ORIGIN, as the room QR is:
    // the set has to be sent to the host it actually reached, and `trust
    // proxy` is set so this is the public name behind Fly's edge.
    const origin = `${_req.protocol}://${_req.get('host')}`;
    res.status(201).json({
      deviceCode: started.deviceCode,
      // Formatted for a human reading it off a screen; the bare form is what
      // the server stores and compares.
      userCode: formatUserCode(started.userCode),
      // Where to go if the QR cannot be scanned, and the same page with the
      // code already filled in, which is what the QR encodes.
      verificationUri: `${origin}/link`,
      verificationUriComplete: `${origin}/link?code=${encodeURIComponent(formatUserCode(started.userCode))}`,
      expiresInSeconds: started.expiresInSeconds,
      intervalSeconds: started.intervalSeconds,
    });
  } catch (err) {
    next(err);
  }
});

// Step two, from the television: has anybody confirmed me yet?
//
// Every outcome but success is a 400 carrying an RFC 8628 code, so the set's
// own logic can stay the standard one. A set that polls too fast is told to
// slow down rather than refused outright, and a code that has run out is
// indistinguishable from one that never existed -- see deviceCode.ts.
authRouter.post('/device/token', devicePollRateLimit, async (req, res, next) => {
  const parsed = deviceTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input.' },
    });
    return;
  }
  try {
    const result = await pollDeviceAuthorization(parsed.data.deviceCode);
    if (result.status === 'approved') {
      const user = await getUserById(result.userId);
      if (!user) {
        // The account was deleted between approval and this poll.
        res.status(400).json({ error: { code: 'ACCESS_DENIED', message: 'That account is no longer available.' } });
        return;
      }
      res.json({ token: signAuthToken(result.userId), user });
      return;
    }
    const codes = {
      pending: ['AUTHORIZATION_PENDING', 'Waiting for you to confirm on your phone.'],
      slow_down: ['SLOW_DOWN', 'Polling too quickly — wait longer between checks.'],
      denied: ['ACCESS_DENIED', 'Sign-in was declined.'],
      expired: ['EXPIRED_TOKEN', 'This code has expired. Start again on your TV.'],
    } as const;
    const [code, message] = codes[result.status];
    res.status(400).json({ error: { code, message } });
  } catch (err) {
    next(err);
  }
});

// Step three, from the phone: what am I being asked to approve?
//
// Lets the confirmation page say "that code is not valid" before offering a
// button, instead of after. Returns the status and nothing else -- never the
// device code, which is what the set polls with.
authRouter.get('/device/pending', requireAuth, async (req, res, next) => {
  try {
    const pending = await peekDeviceAuthorization(normalizeUserCode(req.query.code));
    if (!pending) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'That code is not valid, or it has expired.' } });
      return;
    }
    res.json({ status: pending.status });
  } catch (err) {
    next(err);
  }
});

// Step four, from the phone: yes, this is my television.
//
// requireAuth runs first so the limiter below can key on the account rather
// than the address -- a venue's phones all share one WiFi, and the thing
// being guarded here is the eight-letter code.
authRouter.post('/device/approve', requireAuth, deviceApproveRateLimit, async (req, res, next) => {
  const parsed = deviceDecisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input.' },
    });
    return;
  }
  try {
    const result = await approveDeviceAuthorization(parsed.data.code, req.userId!);
    if (result === 'unknown') {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'That code is not valid, or it has expired.' } });
      return;
    }
    if (result === 'already-decided') {
      res.status(409).json({ error: { code: 'ALREADY_DECIDED', message: 'That code has already been used.' } });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Or: no, I did not ask for this.
//
// Worth having rather than leaving the person to close the tab. A code they
// did not expect is the signal that somebody sent them one, and declining
// ends it now instead of leaving it live until it expires.
authRouter.post('/device/deny', requireAuth, deviceApproveRateLimit, async (req, res, next) => {
  const parsed = deviceDecisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input.' },
    });
    return;
  }
  try {
    const result = await denyDeviceAuthorization(parsed.data.code);
    if (result === 'unknown') {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'That code is not valid, or it has expired.' } });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
