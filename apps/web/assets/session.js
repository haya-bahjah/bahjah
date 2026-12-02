// Shared auth-session helper used across apps/web pages.
// Same-origin only: the API is served from the same host as these pages.
//
// Real accounts and guest (QR/code join) sessions are kept in entirely
// separate localStorage namespaces on purpose: a guest must never show up
// as "signed in to Bahjah" on the rest of the site (header avatar dropdown,
// profile/settings/leaderboard) -- getToken/getUser/fetchMe below only ever
// look at the real-account keys, so every page's existing signed-in check
// keeps working unchanged for guests (it just reports "signed out"). Guest
// state lives under getGuestToken/getGuestUser instead, and self-expires
// after 6 hours to match the short-lived token the server issues.
const BahjahSession = (() => {
  const TOKEN_KEY = 'bahjah_token';
  const USER_KEY = 'bahjah_user';
  const GUEST_TOKEN_KEY = 'bahjah_guest_token';
  const GUEST_USER_KEY = 'bahjah_guest_user';
  const GUEST_SAVED_AT_KEY = 'bahjah_guest_saved_at';
  const GUEST_TTL_MS = 6 * 60 * 60 * 1000;
  // The name and avatar a guest last played under on this device. Unlike
  // the session above it never expires: the 6-hour token is what keeps a
  // guest from staying signed in, and that is unchanged -- this only means
  // the next game's join form opens already filled in, so nobody has to type
  // their name and pick their avatar again every time they play.
  const GUEST_PROFILE_KEY = 'bahjah_guest_profile';

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function getUser() {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  }

  function save(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    syncSessionOnlyNav();
  }

  function clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    syncSessionOnlyNav();
  }

  // Header items marked .session-only belong to signed-in real accounts
  // (currently the "My Games" nav link). They are hidden by default by the
  // injected CSS below and only revealed here -- hidden-then-shown rather
  // than shown-then-hidden, so a signed-out visitor never sees them flash
  // during first paint. Driven centrally from this file because all the
  // pages carrying the shared header already load it, unlike base.css.
  // Guests deliberately do not count as signed in: getToken() only reads
  // the real-account namespace, matching every other signed-in check.
  function syncSessionOnlyNav() {
    document.querySelectorAll('.session-only').forEach((el) => {
      el.classList.toggle('is-visible', !!getToken());
    });
  }

  function saveGuest(token, user) {
    localStorage.setItem(GUEST_TOKEN_KEY, token);
    localStorage.setItem(GUEST_USER_KEY, JSON.stringify(user));
    localStorage.setItem(GUEST_SAVED_AT_KEY, String(Date.now()));
  }

  function clearGuest() {
    localStorage.removeItem(GUEST_TOKEN_KEY);
    localStorage.removeItem(GUEST_USER_KEY);
    localStorage.removeItem(GUEST_SAVED_AT_KEY);
  }

  // Swaps in a token the server renewed over the live socket, keeping the
  // stored guest identity as it is. The saved-at clock restarts with it, so
  // the local six-hour expiry below stays in step with the new token's own.
  //
  // This is what stops the six-hour limit -- which is about an idle session
  // on a shared phone -- from ending a game somebody is in the middle of
  // playing. It only ever runs for a guest whose socket is connected right
  // now, so an abandoned session still lapses exactly on time. A no-op
  // without a guest session to renew, so it can never promote an expired
  // guest, or a signed-in account, into one.
  function replaceGuestToken(token) {
    if (typeof token !== 'string' || !token) return false;
    if (!localStorage.getItem(GUEST_TOKEN_KEY)) return false;
    localStorage.setItem(GUEST_TOKEN_KEY, token);
    localStorage.setItem(GUEST_SAVED_AT_KEY, String(Date.now()));
    return true;
  }

  // The same idea for a real account, and the same guard: a no-op unless an
  // account token is already stored, so it can never promote a guest, or
  // somebody signed out, into a signed-in session. The stored user is left
  // untouched -- only the credential is being replaced.
  function replaceToken(token) {
    if (typeof token !== 'string' || !token) return false;
    if (!localStorage.getItem(TOKEN_KEY)) return false;
    localStorage.setItem(TOKEN_KEY, token);
    return true;
  }

  function getGuestProfile() {
    try {
      const p = JSON.parse(localStorage.getItem(GUEST_PROFILE_KEY) || 'null');
      return p && typeof p.name === 'string' && p.name ? p : null;
    } catch {
      return null;
    }
  }

  // Merges what changed ({ name } and/or { avatar }) into the remembered
  // profile. Called with the name as the guest typed it, not the one the
  // room assigned: "Sara" joining a room that already has one is seated as
  // "Sara2", and should still be offered "Sara" next time.
  function rememberGuestProfile(patch) {
    try {
      const next = Object.assign({}, getGuestProfile() || {}, patch || {});
      if (typeof next.name !== 'string' || !next.name.trim()) return;
      next.name = next.name.trim().slice(0, 24);
      localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify({ name: next.name, avatar: next.avatar || null }));
    } catch {
      // Private mode or storage full: the form just opens empty, as before.
    }
  }

  // Self-expiring: once 6 hours have passed since a guest joined, this
  // clears the stored guest session and returns null, so any lobby page
  // they revisit falls back to the name+avatar entry form again -- prefilled
  // from getGuestProfile(), so getting back in is one tap.
  function getGuestToken() {
    const savedAt = Number(localStorage.getItem(GUEST_SAVED_AT_KEY));
    if (!savedAt || Date.now() - savedAt > GUEST_TTL_MS) {
      clearGuest();
      return null;
    }
    return localStorage.getItem(GUEST_TOKEN_KEY);
  }

  function getGuestUser() {
    if (!getGuestToken()) return null;
    const raw = localStorage.getItem(GUEST_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  }

  // For game-page code that doesn't care whether the visitor is a real
  // account or an active guest -- prefers the real session when both exist.
  function getActiveToken() {
    return getToken() || getGuestToken();
  }

  function getActiveUser() {
    return getUser() || getGuestUser();
  }

  // Verifies a token against the server. Defaults to the stored real-account
  // token and refreshes/clears that same storage on success/failure, exactly
  // as before; pass an explicit token (e.g. a guest token) to just validate
  // it without touching either storage namespace. Returns null if there's no
  // valid session.
  async function fetchMe(tokenOverride) {
    const token = tokenOverride || getToken();
    if (!token) return null;
    try {
      const res = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) {
        if (!tokenOverride) clear();
        return null;
      }
      const data = await res.json();
      // The server hands back a replacement when the session is near its end
      // (see auth/jwt.ts). Banking it here is what keeps a television signed
      // in: a set may sit on its home screen for weeks and never open a
      // socket, so this startup call is the only renewal it ever gets.
      //
      // Only for the stored session -- a caller validating somebody else's
      // token asked not to touch storage, and that still holds.
      if (!tokenOverride) save(typeof data.token === 'string' && data.token ? data.token : token, data.user);
      return data.user;
    } catch {
      // Network hiccup: keep the optimistic cached user rather than signing
      // the visitor out over a transient error.
      return tokenOverride ? null : getUser();
    }
  }

  const sessionOnlyStyle = document.createElement('style');
  sessionOnlyStyle.textContent = '.session-only{ display:none; } .session-only.is-visible{ display:revert; }';
  (document.head || document.documentElement).appendChild(sessionOnlyStyle);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncSessionOnlyNav);
  } else {
    syncSessionOnlyNav();
  }

  return {
    getToken, getUser, save, clear, fetchMe, replaceToken,
    saveGuest, clearGuest, replaceGuestToken, getGuestToken, getGuestUser, getGuestProfile, rememberGuestProfile,
    getActiveToken, getActiveUser,
  };
})();
