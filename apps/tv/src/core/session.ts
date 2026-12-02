import type { Storage } from '../platform/types';

// The television's own session.
//
// A TV is not a personal device. It sits in a living room, powered on for
// months, signed into one account that the whole household effectively
// shares. Two consequences shape this file:
//
//   - The session has to survive reboots and months of standby, so it lives
//     in platform storage rather than memory.
//   - Signing out has to be possible and obvious, because the person who
//     signed in may not be the person holding the remote.

const TOKEN_KEY = 'bahjah_tv_token';
const USER_KEY = 'bahjah_tv_user';

export interface SessionUser {
  id: string;
  fullName: string;
  email?: string | null;
}

export class Session {
  constructor(private readonly storage: Storage) {}

  getToken(): string | null {
    return this.storage.get(TOKEN_KEY);
  }

  getUser(): SessionUser | null {
    const raw = this.storage.get(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as SessionUser;
    } catch {
      // A corrupt record is worse than none: it would have every screen
      // branching on a half-present user. Clear it and let the app sign in
      // again, which it can always do.
      this.storage.remove(USER_KEY);
      return null;
    }
  }

  save(token: string, user: SessionUser): void {
    this.storage.set(TOKEN_KEY, token);
    this.storage.set(USER_KEY, JSON.stringify(user));
  }

  // Replaces the credential and leaves the user alone, for the server's
  // sliding renewal (see the server's auth/jwt.ts). A no-op when there is no
  // session to renew, so a stray renewal can never promote a signed-out
  // television into a signed-in one.
  replaceToken(token: string): boolean {
    if (!token || !this.storage.get(TOKEN_KEY)) return false;
    this.storage.set(TOKEN_KEY, token);
    return true;
  }

  clear(): void {
    this.storage.remove(TOKEN_KEY);
    this.storage.remove(USER_KEY);
  }
}

// An in-memory implementation, for tests and for a platform whose storage is
// not ready yet. Not for production: a television that forgets its session on
// reboot would ask a household to sign in again every time the power blinked.
export class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();

  get(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }

  set(key: string, value: string): void {
    this.map.set(key, value);
  }

  remove(key: string): void {
    this.map.delete(key);
  }
}
