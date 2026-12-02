import type { CorsOptionsDelegate } from 'cors';
import type { Request } from 'express';
import { env } from './env';

// Who may call this API from a browser or a television.
//
// This lives in its own module rather than inline in index.ts for one
// reason: index.ts boots the whole server -- database, Redis, schedulers --
// so nothing in it can be exercised by a test. The rule below sits on the
// request path of every API call and every socket handshake the product
// makes, so it is the last place that should be verified by reading it.
//
// THE RULE
//
// The website is one origin and keeps exactly the treatment it had before
// any of this: allowed, with credentials. A packaged TV app is a different
// origin entirely -- a Tizen or webOS app runs its code from inside its own
// package, so the engine reports 'file://', or the literal string 'null',
// or sends no Origin header at all. Those are allowed too, but without
// Access-Control-Allow-Credentials.
//
// That asymmetry is deliberate. 'null' is an origin an attacker can
// manufacture: any sandboxed iframe or local HTML file presents it. Echoing
// it back *with* credentials would let such a page make credentialed
// requests. Without credentials it can make only the unauthenticated
// requests it could already make with fetch(), and nothing is handed to it.
//
// Nothing is lost by withholding credentials from a television, because a
// cookie was never how this API authenticates. The token lives in
// localStorage and travels in the Authorization header and the socket's
// auth payload -- neither of which a cross-origin page can read.

export function isTvAppOrigin(origin: string): boolean {
  return env.tvAppOrigins.includes(origin);
}

// Shared by the REST delegate and the socket.io handshake so the two cannot
// drift apart. `undefined` means the request carried no Origin header at
// all: a same-origin call, a packaged app's engine, or a non-browser client.
// There is no cross-origin context to protect, and refusing it would refuse
// the website's own same-origin traffic.
export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  if (origin === env.webOrigin) return true;
  return isTvAppOrigin(origin);
}

// Credentials are granted to the website and to nobody else. Kept separate
// from isAllowedOrigin because socket.io cannot vary credentials per origin
// and so does not use this.
export function mayUseCredentials(origin: string | undefined): boolean {
  return origin === env.webOrigin;
}

export const corsDelegate: CorsOptionsDelegate<Request> = (req, done) => {
  const origin = req.headers.origin;
  if (!isAllowedOrigin(origin)) {
    done(null, { origin: false });
    return;
  }
  done(null, { origin: true, credentials: mayUseCredentials(origin) });
};

// socket.io takes one CorsOptions rather than a delegate, so credentials
// stays on for every allowed origin -- exactly as it was before the TV
// origins were added, so the website's polling transport is untouched.
//
// That is safe here only because a cookie is not what authorises a socket:
// rooms/socket.ts refuses any handshake whose auth payload carries no valid
// token, and a cross-origin page cannot read the victim's token out of
// localStorage. A connection from a manufactured 'null' origin is therefore
// an unauthenticated connection, which is turned away on the next step
// whatever CORS allowed.
export function socketOriginCheck(
  origin: string | undefined,
  done: (err: Error | null, allow?: boolean) => void
): void {
  done(null, isAllowedOrigin(origin));
}
