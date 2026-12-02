# apps/tv — the Bahjah television client

One codebase, several stores. This directory holds the client that runs **on
the television**; the phones keep using `apps/web`, and both talk to the same
`apps/server`.

## Why it is shaped like this

A television app has to ship to several stores, and each store's build is a
separate entity: a rendering fault on Samsung is not a fault on LG, and fixing
it must not mean resubmitting LG's build. That only works if there is one
source tree and the platform differences are contained.

So:

```
src/
  core/        No React Native. No DOM. Testable in Node.
  platform/    Where platforms are allowed to differ, and nowhere else.
```

**`core/` imports nothing platform-specific on purpose.** Two things follow,
and both are the point:

- It can be tested against a real server, in Node, which is how it was. A core
  that could only run on a television could only be tested on one.
- It is portable. The same core serves tvOS and Android TV through React
  Native, and would serve a packaged webOS build through `react-native-web` —
  which is the spike that decides whether this stays one codebase or becomes
  two.

**`platform/` is the only place a platform may be named.** The moment
`if (platform === 'tv-tizen')` appears inside a screen, the codebase has begun
to fork along store lines while still pretending to be one thing, and nothing
will warn you. Two rules for anything added there:

1. Prefer feature detection to platform identity. A capability check ages
   well; a name check becomes a liability the moment a vendor ships a newer
   engine that no longer needs the workaround.
2. If a workaround is for an old *engine* rather than a *platform*, put it
   behind a capability flag, not behind the name.

## What is in here

| Path | What it is |
|---|---|
| `core/session.ts` | The television's own session, in platform storage so it survives reboots |
| `core/api.ts` | REST client. Base URL is injected at build time — a packaged app has no useful origin to infer it from |
| `core/deviceAuth.ts` | The sign-in loop (RFC 8628): ask for a code, show it, poll until a phone confirms |
| `core/roomSocket.ts` | The supervisor that keeps the set in its room |
| `platform/types.ts` | The adapter interface |
| `platform/keymaps.ts` | Which code each vendor's remote sends, as plain data |
| `platform/web.ts` | The adapter for every packaged **web** build — Tizen, webOS, and the staging views |

### `roomSocket.ts` is a port, not a rewrite

It comes from `apps/web/assets/room-socket.js`, which was written against
failures that actually happened to players: being dropped from games for no
reason, phones left showing a screen the room had moved past, sessions
expiring mid-game. It is ported because the web copy reaches for the DOM and a
React Native television has none — but the constants, the `connect_error`
classification and the join-retry are **unchanged**, because they were arrived
at by experiment and a fresh guess would be worse.

Four things in it look like details and are not. They are documented at the
top of the file; the short version is that `auth` must be a function, that
`tryAllTransports` is what makes websocket-with-fallback actually fall back,
that a refused handshake is terminal so reconnection has to be driven by us,
and that being connected is not the same as having joined.

## What is verified, and what is not

Be precise about this, because the gap is real.

**Verified against a real server** (Postgres, Redis, the actual
`apps/server`):

- A television with no session signs in without anything typed on it, and the
  code it shows is readable off a screen
- The session persists, and `/me` renews it when it nears expiry
- A room opened by the TV is recorded against the TV build — read back out of
  Postgres, not asserted
- The socket connects, the server confirms the join, and room state arrives
- **The set recovers on its own across a real server restart** — the server is
  killed and restarted, and the supervisor goes `online → reconnecting →
  online` and genuinely re-joins

**Verified against a stubbed DOM** (no bundler yet, so no browser):

- Each vendor's remote maps to intent rather than key codes
- Samsung's hardware Back arrives on its own event, which a keydown-only build
  would miss entirely
- Back does not exit a screen while somebody is deleting a character — on
  webOS, Back *is* Backspace
- Storage that throws on every access does not take the app down

**Not verified at all:**

- Anything on an actual television
- Any tvOS build. That needs Apple hardware — a rented macOS CI runner is the
  cheap way, not a Mac purchase, and `react-native-tvos` plus
  `@react-native-tvos/config-tv` is the documented route
- The React Native app shell and screens, which do not exist yet: the design
  stage comes next and will specify them

## Next

1. The React Native app shell, Android TV first — it is a tier-1 platform
   (Sony runs Google TV) *and* it builds and runs on Linux, so it validates
   the whole shared tree before Apple hardware is involved.
2. The tvOS target, once there is a way to build it.
3. The `react-native-web` spike on a real 2022 LG panel, which decides whether
   LG joins this codebase or gets its own.
