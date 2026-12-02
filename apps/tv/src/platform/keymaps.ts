import type { RemoteKey } from './types';

// Which button a television's remote actually sent.
//
// Kept as plain data, with no platform imports, for two reasons. It
// typechecks and can be tested anywhere, which matters because this is
// knowledge that is tedious to rediscover and easy to get subtly wrong. And
// it means the React Native binding for each platform is a handful of lines
// around a lookup rather than a place where logic accumulates.
//
// TV remotes agree on almost nothing. The arrows and Enter are broadly
// consistent; everything past that is per-vendor, and Back in particular is
// a different code on every platform -- which is why screens are given the
// abstract RemoteKey and never a code.

// Samsung's Tizen web runtime. Tizen also fires a separate `tizenhwkey`
// event for the hardware Back/Exit buttons, which the adapter has to listen
// for in addition to keydown; the code below is the one keydown reports.
export const TIZEN_KEYS: Readonly<Record<number, RemoteKey>> = {
  38: 'up',
  40: 'down',
  37: 'left',
  39: 'right',
  13: 'select',
  10009: 'back',
  10252: 'playPause',
  412: 'rewind',
  417: 'fastForward',
};

// LG's webOS. Back is the standard browser Backspace code rather than a
// vendor one, which is a trap in the other direction: a text field that does
// not stop propagation will exit the screen while somebody is deleting a
// character.
export const WEBOS_KEYS: Readonly<Record<number, RemoteKey>> = {
  38: 'up',
  40: 'down',
  37: 'left',
  39: 'right',
  13: 'select',
  461: 'back',
  415: 'playPause',
  412: 'rewind',
  417: 'fastForward',
};

// A desktop browser, which is how the staging web views are driven and how
// most development actually happens. Escape stands in for Back because no
// keyboard has one.
export const BROWSER_KEYS: Readonly<Record<number, RemoteKey>> = {
  38: 'up',
  40: 'down',
  37: 'left',
  39: 'right',
  13: 'select',
  27: 'back',
  8: 'back',
  32: 'playPause',
};

// React Native's own TV event names, for tvOS and Android TV. These do not
// come through as key codes at all -- the platform delivers named events --
// so this maps names rather than numbers, and exists so the two RN bindings
// share one vocabulary instead of each inventing its own.
export const RN_TV_EVENTS: Readonly<Record<string, RemoteKey>> = {
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
  select: 'select',
  // tvOS sends 'menu' for the Siri Remote's Back; Android TV sends
  // 'hardwareBackPress' through BackHandler rather than through the TV event
  // emitter, so the Android binding wires that separately and maps it here.
  menu: 'back',
  back: 'back',
  playPause: 'playPause',
  rewind: 'rewind',
  fastForward: 'fastForward',
};

export type KeyMap = Readonly<Record<number, RemoteKey>>;

// Which numeric map a packaged web build should use. Chosen by BUILD TARGET
// rather than sniffed at runtime: a build already knows which store it is
// for, and sniffing a user-agent to decide how to read a remote is how a
// future firmware update breaks the back button.
export function keyMapFor(target: 'tizen' | 'webos' | 'browser'): KeyMap {
  switch (target) {
    case 'tizen':
      return TIZEN_KEYS;
    case 'webos':
      return WEBOS_KEYS;
    case 'browser':
      return BROWSER_KEYS;
  }
}
