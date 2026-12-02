import type { RoomClient } from '@bahjah/shared';

// The only place platform differences are allowed to live.
//
// One source tree serves every TV store, which is the whole point of the
// architecture -- a rendering fault on Samsung is fixed once, in one file,
// and only Samsung's artifact is resubmitted. That only holds if platform
// differences are contained. The moment `if (platform === 'tv-tizen')`
// appears inside a screen, the codebase has started to fork along store
// lines while still pretending to be one thing, and nothing will warn you.
//
// So: platforms differ here and nowhere else. A screen asks the adapter what
// it needs and does not know, or care, which television it is running on.
//
// TWO RULES FOR WHAT GOES IN AN IMPLEMENTATION
//
// 1. Prefer feature detection to platform identity. `CSS.supports(...)` or a
//    typeof check ages well; a name check becomes a liability the moment a
//    vendor ships a newer engine that no longer needs the workaround. The
//    name is for the things that genuinely differ in kind -- which key code
//    the remote's back button sends -- not for capability.
//
// 2. If a workaround is for an old engine rather than for a platform, it
//    belongs behind a capability flag below, not behind the name.

// Which remote button was pressed. Deliberately a small, abstract set: TV
// remotes agree on very little, and a screen should reason about intent
// ("the user went back") rather than about a vendor's key code.
export type RemoteKey =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'select'
  | 'back'
  | 'playPause'
  | 'rewind'
  | 'fastForward';

export interface PlatformCapabilities {
  // LG's Magic Remote is a pointer as well as a D-pad, and LG's own
  // certification expects pointer input to work. Nothing else has one, so a
  // screen that wants hover affordances asks for this rather than asking
  // whether it is on webOS.
  pointer: boolean;
  // Whether the engine can be trusted with modern CSS. Packaged web builds
  // run on whatever Chromium the set shipped with -- webOS 22 is Chromium
  // 87, a 2024 set is 108 -- so this is set by the BUILD TARGET, not probed
  // at runtime, and the transpile level is chosen to match.
  modernCss: boolean;
  // Whether the app can exit to the launcher under its own power. tvOS does
  // not let an app close itself; Tizen and webOS expect it on the back
  // button from the home screen.
  canExitApp: boolean;
}

export interface PlatformAdapter {
  // Which build this is, in the same vocabulary the server records against a
  // room (see RoomClient in packages/shared), so a bug report and an
  // analytics row use one name for one thing.
  readonly client: RoomClient;
  // The store release, reported with client errors so a crash can be tied to
  // a submitted build rather than to "the TV app".
  readonly appVersion: string;
  readonly capabilities: PlatformCapabilities;

  // Where the app keeps its session. A television is a shared device left
  // powered on for months, so this has to survive a reboot -- which rules
  // out anything in memory, and on a packaged web build means the storage
  // the platform provides rather than the one a browser tab would use.
  readonly storage: Storage;

  // Remote input, normalized. Returns its own teardown rather than relying
  // on a matching remove call: every platform registers differently, and a
  // listener that outlives its screen is the kind of leak a television,
  // running for weeks, actually notices.
  onRemoteKey(handler: (key: RemoteKey) => void): () => void;

  // The app being sent to the background and brought back. A television is
  // switched to a different input and returned to hours later, so this is
  // the signal to re-check the session and the room rather than assume the
  // socket survived.
  onResume(handler: () => void): () => void;
  onPause(handler: () => void): () => void;

  // Leave the app. A no-op where the platform forbids it, so a caller does
  // not have to branch -- see capabilities.canExitApp to decide whether to
  // offer it in the first place.
  exitApp(): void;
}

// What the adapter must provide, and no more. Deliberately narrower than
// either localStorage or AsyncStorage: the core only ever stores a session
// token and a little state, and a wide interface would invite a screen to
// treat the television as a database.
//
// Synchronous because the packaged-web platforms are, and because the core
// reads the token on every reconnect; an async read there would mean the
// supervisor could not answer "what token do I hold" without awaiting.
export interface Storage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}
