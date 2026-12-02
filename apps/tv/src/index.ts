// The television client's platform-agnostic core.
//
// Nothing here imports React Native, by design. Two things follow from that,
// and both are the point:
//
//   - It is testable. The socket supervisor, the sign-in loop and the API
//     client can be exercised in Node against a real server, which is how
//     they were verified. A core that could only run on a television could
//     only be tested on one.
//
//   - It is portable. The same core serves tvOS and Android TV through React
//     Native, and would serve a packaged webOS build through
//     react-native-web -- which is the spike that decides whether this stays
//     one codebase or becomes two.
//
// Platform-specific code lives behind the adapter in src/platform/types.ts,
// and nowhere else. See that file for why.
export { Api, ApiError } from './core/api';
export type { ApiOptions, ApiErrorBody } from './core/api';
export { DeviceAuth } from './core/deviceAuth';
export type { DeviceAuthStart, DeviceAuthOutcome, DeviceAuthHandlers } from './core/deviceAuth';
export { Session, MemoryStorage } from './core/session';
export type { SessionUser } from './core/session';
export { createRoomSocket } from './core/roomSocket';
export type { ConnectionState, RoomSocketHandle, RoomSocketOptions } from './core/roomSocket';
export type { PlatformAdapter, PlatformCapabilities, RemoteKey, Storage } from './platform/types';
export { WebPlatformAdapter } from './platform/web';
export type { WebAdapterOptions } from './platform/web';
export {
  keyMapFor,
  BROWSER_KEYS,
  RN_TV_EVENTS,
  TIZEN_KEYS,
  WEBOS_KEYS,
  type KeyMap,
} from './platform/keymaps';
