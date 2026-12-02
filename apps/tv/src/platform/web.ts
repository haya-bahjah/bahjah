import type { RoomClient } from '@bahjah/shared';
import { keyMapFor, type KeyMap } from './keymaps';
import type { PlatformAdapter, PlatformCapabilities, RemoteKey, Storage } from './types';

// The adapter for every packaged WEB build: Samsung Tizen, LG webOS, and the
// staging views in a desktop browser.
//
// This is the one implementation with no React Native in it, which makes it
// the only one that can be written and verified without a television -- and
// it is also the target of the react-native-web spike that decides whether
// LG joins the single codebase or gets a client of its own. Either way this
// code is the LG path, so it is real rather than a placeholder.

export interface WebAdapterOptions {
  client: RoomClient;
  appVersion: string;
  // Which remote to expect, and how modern the engine is. Both are decided by
  // the BUILD, not probed: a build already knows which store it is for, and
  // sniffing a user-agent to decide how to read a remote is how a firmware
  // update breaks the back button.
  target: 'tizen' | 'webos' | 'browser';
  modernCss: boolean;
}

// localStorage, with every access guarded.
//
// A television's storage is not the reliable thing a developer's browser
// suggests. Tizen and webOS both clear app storage on an update, a set with
// no free space throws on write rather than returning false, and a packaged
// app loaded from file:// has had access denied outright on some firmware.
// None of that may break the app: losing a session means signing in again,
// which is recoverable; throwing on boot is not.
class WebStorage implements Storage {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  set(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* out of space, or denied on this firmware */
    }
  }

  remove(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* nothing to do, and nothing worth failing over */
    }
  }
}

export class WebPlatformAdapter implements PlatformAdapter {
  readonly client: RoomClient;
  readonly appVersion: string;
  readonly capabilities: PlatformCapabilities;
  readonly storage: Storage = new WebStorage();

  private readonly keyMap: KeyMap;
  private readonly target: WebAdapterOptions['target'];

  constructor(options: WebAdapterOptions) {
    this.client = options.client;
    this.appVersion = options.appVersion;
    this.target = options.target;
    this.keyMap = keyMapFor(options.target);
    this.capabilities = {
      // Only LG has a pointer, and LG's certification expects it to work.
      pointer: options.target === 'webos',
      modernCss: options.modernCss,
      // Tizen and webOS both expect an app to close itself on Back from the
      // home screen; a browser tab has nothing to close.
      canExitApp: options.target !== 'browser',
    };
  }

  onRemoteKey(handler: (key: RemoteKey) => void): () => void {
    const onKeyDown = (event: KeyboardEvent) => {
      const mapped = this.keyMap[event.keyCode];
      if (!mapped) return;
      // Back on webOS is Backspace (461 is its own code, but 8 arrives too on
      // some firmware), so a screen with a text field would otherwise exit
      // while somebody deletes a character. Let the field have it.
      const target = event.target as { tagName?: string } | null;
      const tag = target?.tagName;
      if (mapped === 'back' && (tag === 'INPUT' || tag === 'TEXTAREA')) return;
      event.preventDefault();
      handler(mapped);
    };
    window.addEventListener('keydown', onKeyDown);

    // Samsung delivers the hardware Back and Exit buttons on their own event
    // rather than through keydown, so a Tizen build that only listens to
    // keydown has no working Back button at all.
    const onTizenKey = (event: Event) => {
      const name = (event as Event & { keyName?: string }).keyName;
      if (name === 'back' || name === 'exit') handler('back');
    };
    if (this.target === 'tizen') {
      window.addEventListener('tizenhwkey', onTizenKey);
    }

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (this.target === 'tizen') window.removeEventListener('tizenhwkey', onTizenKey);
    };
  }

  // A television is switched to another input and come back to hours later,
  // which looks to the app like a tab being hidden and shown. This is the
  // signal to re-check the session and nudge the socket rather than trust
  // that either survived.
  onResume(handler: () => void): () => void {
    const onVisible = () => {
      if (!document.hidden) handler();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }

  onPause(handler: () => void): () => void {
    const onHidden = () => {
      if (document.hidden) handler();
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => document.removeEventListener('visibilitychange', onHidden);
  }

  exitApp(): void {
    // Each platform closes an app its own way, and none of them is
    // window.close(). A browser build simply cannot, which is what
    // capabilities.canExitApp tells a caller before it offers the option.
    const platformGlobal = window as unknown as {
      tizen?: { application?: { getCurrentApplication(): { exit(): void } } };
      webOS?: { platformBack?: () => void };
    };
    try {
      if (this.target === 'tizen') {
        platformGlobal.tizen?.application?.getCurrentApplication().exit();
        return;
      }
      if (this.target === 'webos') {
        platformGlobal.webOS?.platformBack?.();
      }
    } catch {
      /* nothing sensible to do if the platform refuses to close its own app */
    }
  }
}
