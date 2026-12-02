import { Api, ApiError } from './api';
import type { Session, SessionUser } from './session';

// Signing the television in, from the television's side.
//
// The server half is in apps/server/src/modules/auth/deviceCode.ts and
// explains the flow and why approval is a deliberate tap. This is the half
// that sits on screen: ask for a code, show it, and poll until somebody's
// phone confirms it.
//
// THE PART THAT IS EASY TO GET WRONG
//
// Polling. The server states an interval and answers SLOW_DOWN to anything
// faster, and RFC 8628 requires the client to then *increase* its interval
// rather than retry at the same rate. A set that ignores that does not fail
// loudly -- it just keeps getting refused while the screen says "waiting",
// and because every television in every household would be doing it, the
// cost lands on the server rather than on the person who wrote it.

export interface DeviceAuthStart {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  expiresInSeconds: number;
  intervalSeconds: number;
}

export type DeviceAuthOutcome =
  | { status: 'signed-in'; user: SessionUser }
  | { status: 'declined' }
  | { status: 'expired' }
  | { status: 'cancelled' };

// How much to add to the interval each time the server says we are too fast.
// RFC 8628's own figure.
const SLOW_DOWN_STEP_SECONDS = 5;

export interface DeviceAuthHandlers {
  // Called once the code is ready, so the screen can draw the QR and the
  // short code. The QR should encode verificationUriComplete -- it carries
  // the code, so a scan lands on the confirmation rather than on a form.
  onCode(start: DeviceAuthStart): void;
  // Called when the set is told to wait longer, so a screen can show that
  // it is still trying rather than appearing to have stalled.
  onSlowDown?(intervalSeconds: number): void;
}

export class DeviceAuth {
  private cancelled = false;

  constructor(
    private readonly api: Api,
    private readonly session: Session
  ) {}

  // Resolves only when the sign-in has actually concluded, one way or
  // another. The caller renders from onCode and awaits this.
  async run(handlers: DeviceAuthHandlers): Promise<DeviceAuthOutcome> {
    this.cancelled = false;
    const start = await this.api.request<DeviceAuthStart>('/api/auth/device/code', {
      method: 'POST',
      authenticated: false,
    });
    handlers.onCode(start);

    let intervalSeconds = start.intervalSeconds;
    // The server expires the code on its own; this is the client's matching
    // stop, so a set left on the sign-in screen does not poll for ever
    // against a code that is already dead.
    const deadline = Date.now() + start.expiresInSeconds * 1000;

    while (!this.cancelled && Date.now() < deadline) {
      await sleep(intervalSeconds * 1000);
      if (this.cancelled) break;

      try {
        const data = await this.api.request<{ token: string; user: SessionUser }>(
          '/api/auth/device/token',
          { method: 'POST', body: { deviceCode: start.deviceCode }, authenticated: false }
        );
        this.session.save(data.token, data.user);
        return { status: 'signed-in', user: data.user };
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        switch (err.code) {
          case 'AUTHORIZATION_PENDING':
            // Nobody has confirmed yet. This is the normal answer.
            break;
          case 'SLOW_DOWN':
            intervalSeconds += SLOW_DOWN_STEP_SECONDS;
            handlers.onSlowDown?.(intervalSeconds);
            break;
          case 'ACCESS_DENIED':
            return { status: 'declined' };
          case 'EXPIRED_TOKEN':
            return { status: 'expired' };
          default:
            throw err;
        }
      }
    }

    return this.cancelled ? { status: 'cancelled' } : { status: 'expired' };
  }

  // Stops the loop -- for a person who walks away from the sign-in screen,
  // or a set being sent to standby mid-flow. The code is left to expire on
  // the server rather than being revoked, because there is nothing to revoke
  // it with: the user code is what cancels, and the phone holds it.
  cancel(): void {
    this.cancelled = true;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
