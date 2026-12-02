import { io, type Socket } from 'socket.io-client';
import type { Session } from './session';

// The supervisor that keeps a television in its room.
//
// Ported from apps/web/assets/room-socket.js, which was written against a set
// of failures that had actually happened to players: being dropped from games
// for no reason, phones left showing a screen the rest of the room had moved
// past, and sessions that expired mid-game. The behaviour here is not
// defensive programming in the abstract -- every branch is a thing that went
// wrong in production.
//
// It is ported rather than imported because the web copy reaches for the DOM
// (visibilitychange, a CustomEvent for connection state) and a React Native
// television has neither. What it does NOT do is rewrite the logic: the
// constants, the classification of connect_error, and the join-retry are the
// web version's, because they were arrived at by experiment and a fresh guess
// would be worse.
//
// FOUR THINGS THAT LOOK LIKE DETAILS AND ARE NOT
//
// 1. `auth` is a FUNCTION. socket.io re-reads a function on every attempt and
//    an object literal only once, so a socket built with an object keeps
//    presenting the token it was born with -- which is exactly the expired one
//    that caused the reconnect.
//
// 2. `tryAllTransports` must be on. Listing transports as
//    ['websocket', 'polling'] does NOT mean "try websocket, fall back to
//    polling"; without this flag socket.io never falls back at all, which
//    takes a viewer behind a proxy that blocks websockets from slow to unable
//    to play.
//
// 3. A handshake refused by server middleware is TERMINAL. One connect_error,
//    then the manager goes idle and never retries, so the screen sits on an
//    error until the app is restarted. Reconnection has to be driven here.
//
// 4. Joining is confirmed, not assumed. The server answers room:joined, and
//    until it does the join is re-sent -- a socket can be connected and not
//    in the room, which looks identical to a working connection and is why
//    phones used to sit on a stale screen.

const JOIN_CONFIRM_TIMEOUT_MS = 4000;
const JOIN_MAX_ATTEMPTS = 6;
const MEMBERSHIP_RACE_ATTEMPTS = 3;
// Refusals that will never succeed however many times they are retried.
const TERMINAL_JOIN_ERRORS = new Set([
  'ROOM_NOT_FOUND',
  'ROOM_ENDED',
  'INVALID_CODE',
  'ROOM_NOT_JOINABLE',
]);
const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 10000];
// A token the server rejects is worth replacing and retrying, but only a few
// times: past that it is not a stale token, it is a wrong one, and retrying
// forever would hide that behind a spinner.
const AUTH_RETRY_LIMIT = 3;

export type ConnectionState = 'connecting' | 'online' | 'reconnecting' | 'offline';

export interface RoomSocketOptions {
  baseUrl: string;
  code: string;
  session: Session;
  onState?: (state: ConnectionState) => void;
  // Reported rather than thrown: a television has no console, so a fault
  // that is only visible in one is not visible at all.
  onError?: (message: string) => void;
}

export interface RoomSocketHandle {
  on(event: string, handler: (...args: unknown[]) => void): void;
  emit(event: string, ...args: unknown[]): void;
  // The television coming back from standby, or the network returning. The
  // web version hangs this on visibilitychange; on a TV the platform adapter
  // calls it from onResume.
  nudge(): void;
  close(): void;
  readonly state: ConnectionState;
}

export function createRoomSocket(options: RoomSocketOptions): RoomSocketHandle {
  const { baseUrl, code, session } = options;

  let state: ConnectionState = 'connecting';
  let retries = 0;
  let authRetries = 0;
  let joined = false;
  let joinAttempts = 0;
  let membershipRefusals = 0;
  let joinTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  // Set when the caller closed the socket on purpose. Everything that would
  // otherwise reconnect checks this first, so tearing a screen down does not
  // leave a supervisor quietly dialling back in.
  let standDown = false;

  const setState = (next: ConnectionState) => {
    if (state === next) return;
    state = next;
    options.onState?.(next);
  };

  const socket: Socket = io(baseUrl, {
    // See note 1: a function, re-read on every attempt.
    auth: (cb: (data: Record<string, unknown>) => void) => {
      cb({ token: session.getToken() });
    },
    transports: ['websocket', 'polling'],
    // See note 2.
    tryAllTransports: true,
    // Reconnection is driven here rather than by socket.io, because its own
    // reconnection does not survive a refused handshake (note 3).
    reconnection: false,
    autoConnect: true,
  });

  function clearJoinTimer() {
    if (joinTimer !== null) {
      clearTimeout(joinTimer);
      joinTimer = null;
    }
  }

  function scheduleReconnect() {
    if (standDown || reconnectTimer !== null) return;
    setState('reconnecting');
    const delay = RECONNECT_DELAYS_MS[Math.min(retries, RECONNECT_DELAYS_MS.length - 1)];
    retries += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (standDown) return;
      // connect() revives a manager that has gone idle, which is the state a
      // refused handshake leaves it in.
      socket.connect();
    }, delay);
  }

  function sendJoin() {
    if (standDown || joined) return;
    if (joinAttempts >= JOIN_MAX_ATTEMPTS) {
      setState('offline');
      options.onError?.('Could not join the room.');
      return;
    }
    joinAttempts += 1;
    socket.emit('room:join', { code });
    // See note 4: connected is not joined. If the server does not confirm,
    // ask again rather than sitting on a screen that will never update.
    clearJoinTimer();
    joinTimer = setTimeout(sendJoin, JOIN_CONFIRM_TIMEOUT_MS);
  }

  socket.on('connect', () => {
    retries = 0;
    authRetries = 0;
    joined = false;
    joinAttempts = 0;
    sendJoin();
  });

  socket.on('room:joined', () => {
    joined = true;
    membershipRefusals = 0;
    clearJoinTimer();
    setState('online');
  });

  socket.on('room:error', (err: { code?: string; message?: string }) => {
    const errCode = err?.code;
    if (!errCode) return;

    // The server says this socket is not in the room. That is recoverable by
    // joining again, and treating it as fatal is what used to strand a player
    // on an empty screen whose only way out was a new room.
    if (errCode === 'NOT_IN_ROOM') {
      joined = false;
      sendJoin();
      return;
    }

    // A join racing the membership record. Retried a few times, then given
    // up on, so a genuine non-member is not retried for ever.
    if (errCode === 'NOT_A_MEMBER') {
      membershipRefusals += 1;
      if (membershipRefusals >= MEMBERSHIP_RACE_ATTEMPTS) {
        setState('offline');
        options.onError?.(err.message ?? 'Not a member of this room.');
        return;
      }
      sendJoin();
      return;
    }

    if (TERMINAL_JOIN_ERRORS.has(errCode)) {
      standDown = true;
      clearJoinTimer();
      setState('offline');
      options.onError?.(err.message ?? errCode);
    }
    // Anything else is a rejected ACTION, not a broken room -- the room is
    // still fine and the screen that asked should hear about it, which it
    // does through its own listener.
  });

  // The server renews a near-expired session rather than letting it lapse
  // mid-evening. Banking it is what makes the NEXT reconnect work: see the
  // server's auth/jwt.ts for the sliding window and its ceiling.
  socket.on('session:account-token', (payload: { token?: string }) => {
    if (payload?.token) session.replaceToken(payload.token);
  });

  socket.on('disconnect', (reason: string) => {
    joined = false;
    clearJoinTimer();
    // We closed it ourselves. Do not dial back in.
    if (reason === 'io client disconnect') {
      standDown = true;
      setState('offline');
      return;
    }
    // The server closed it. socket.io reports this as final and will not
    // retry, so the retry is ours to make.
    if (reason === 'io server disconnect') {
      scheduleReconnect();
      return;
    }
    scheduleReconnect();
  });

  socket.on('connect_error', (err: Error & { data?: { code?: string } }) => {
    const refusal = err?.data?.code;
    const refusedByServer = refusal === 'TOKEN_EXPIRED' || refusal === 'UNAUTHENTICATED';
    if (refusedByServer) {
      authRetries += 1;
      if (authRetries > AUTH_RETRY_LIMIT) {
        // Not a stale token -- a wrong one. Stop, and say so, rather than
        // spinning behind a "connecting" message for ever.
        standDown = true;
        setState('offline');
        options.onError?.('Signed out. Sign in again on this TV.');
        return;
      }
    }
    scheduleReconnect();
  });

  return {
    on(event, handler) {
      socket.on(event, handler as never);
    },
    emit(event, ...args) {
      socket.emit(event, ...args);
    },
    nudge() {
      if (standDown) return;
      if (!socket.connected) {
        // Cancel any pending backoff and try at once: the person is looking
        // at the television now, and waiting out a ten-second delay in front
        // of them is the whole problem this exists to avoid.
        if (reconnectTimer !== null) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        retries = 0;
        setState('connecting');
        socket.connect();
        return;
      }
      if (!joined) sendJoin();
    },
    close() {
      standDown = true;
      clearJoinTimer();
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      socket.close();
    },
    get state() {
      return state;
    },
  };
}
