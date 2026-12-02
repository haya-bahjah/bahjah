import type { RoomClient } from '@bahjah/shared';
import type { Session } from './session';

// Talking to the Bahjah server from a television.
//
// The base URL is injected rather than read from the current origin: a
// packaged app has no useful origin at all -- Tizen and webOS serve their own
// code from file:// -- so there is nothing to infer it from. It is set at
// BUILD time, which is also what lets one source tree produce a staging
// build and a store build (see the server's CORS allowlist, which is what
// makes a file:// origin acceptable in the first place).

export interface ApiErrorBody {
  code: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiOptions {
  baseUrl: string;
  client: RoomClient;
  session: Session;
  // Injected so the core stays free of any platform's networking. Node's
  // fetch, a browser's, or React Native's all satisfy it.
  fetchImpl?: typeof fetch;
}

export class Api {
  private readonly baseUrl: string;
  private readonly client: RoomClient;
  private readonly session: Session;
  private readonly doFetch: typeof fetch;

  constructor(options: ApiOptions) {
    // A trailing slash here produces '//api/...' on every call, which some
    // proxies normalize and some do not.
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.client = options.client;
    this.session = options.session;
    this.doFetch = options.fetchImpl ?? fetch;
  }

  async request<T>(
    path: string,
    init: { method?: string; body?: unknown; authenticated?: boolean } = {}
  ): Promise<T> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    // Default to sending the token when there is one: nearly every call
    // wants it, and the device-sign-in calls that must not send it say so.
    if (init.authenticated !== false) {
      const token = this.session.getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }

    const res = await this.doFetch(`${this.baseUrl}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });

    if (res.status === 204) return undefined as T;

    const data = (await res.json().catch(() => ({}))) as { error?: ApiErrorBody } & T;
    if (!res.ok) {
      const error = data.error;
      throw new ApiError(res.status, error?.code ?? 'UNKNOWN', error?.message ?? 'Request failed.');
    }
    return data;
  }

  // Every room this television opens is attributed to this build, which is
  // how the admin dashboard can answer whether the TV apps are being used at
  // all. Sent on creation only -- the server stores it on the room and
  // copies it onto the game's history row when the game finishes.
  createRoom(gameType: string): Promise<{ room: { code: string; gameType: string } }> {
    return this.request('/api/rooms', {
      method: 'POST',
      body: { gameType, client: this.client },
    });
  }

  // Also renews the session when it is near its end: the server hands back a
  // replacement token, which is banked here. A television can sit on its
  // home screen for weeks without opening a socket, so this startup call is
  // the only renewal it would otherwise get.
  async me(): Promise<{ id: string; fullName: string } | null> {
    try {
      const data = await this.request<{ user: { id: string; fullName: string }; token?: string }>(
        '/api/auth/me'
      );
      if (data.token) this.session.replaceToken(data.token);
      return data.user;
    } catch (err) {
      // A rejected token means this television is signed out, whatever the
      // reason -- expired, revoked, or the account deleted. Anything else is
      // a network problem and the cached session is still good.
      if (err instanceof ApiError && err.status === 401) {
        this.session.clear();
        return null;
      }
      throw err;
    }
  }

  // Report a fault to the server, since a television has no console to show
  // one in. Never throws and never awaits anything the caller depends on: a
  // diagnostic that can break the screen it is diagnosing is worse than none.
  reportError(message: string, extra: { stack?: string; screen?: string; appVersion?: string } = {}): void {
    void this.request('/api/diagnostics/client-error', {
      method: 'POST',
      authenticated: false,
      body: {
        message: message.slice(0, 500),
        client: this.client,
        ...(extra.stack ? { stack: extra.stack.slice(0, 2000) } : {}),
        ...(extra.screen ? { screen: extra.screen.slice(0, 120) } : {}),
        ...(extra.appVersion ? { appVersion: extra.appVersion.slice(0, 60) } : {}),
      },
    }).catch(() => undefined);
  }
}
