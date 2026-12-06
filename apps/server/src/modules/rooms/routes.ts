import { Router } from 'express';
import QRCode from 'qrcode';
import { requireAuth } from '../auth/middleware';
import { signGuestToken } from '../auth/jwt';
import { createGuestUser } from '../auth/service';
import { createRoomRateLimit, guestJoinRateLimit } from '../../middleware/rateLimit';
import { getConnectedUserIds } from './presence';
import {
  assertGuestJoinable,
  createRoom,
  getRoomEventLang,
  getRoomGameType,
  getRoomSummary,
  isRoomMember,
  joinRoom,
  openRoomsForEventCode,
  RoomError,
  uniqueDisplayName,
} from './service';
import { getEventByRoomCode } from '../events/registry';
import { createRoomSchema, guestJoinSchema } from './validation';

// Codes reach us pasted from wherever the player copied them, and a copy
// that picked up a space, a newline or a zero-width character would 404 a
// room that is sitting right there. Strip anything that is not part of a
// code rather than making the player retype it.
function normalizeRoomCode(raw: string): string {
  return String(raw ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export const roomsRouter = Router();

// No requireActiveAccess here either. An account without a Day Pass may open
// a room: the lobby shows it locked -- code and QR hidden, page greyed out --
// under a Day Pass checkout, so paying happens right there instead of a trip
// to Settings. Nothing is given away by it: a locked room cannot start a game
// (startRoom/restartRoom run assertHostMayStart), and its code is never shown.
roomsRouter.post('/', requireAuth, createRoomRateLimit, async (req, res, next) => {
  const parsed = createRoomSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input.' },
    });
    return;
  }
  try {
    const room = await createRoom(req.userId!, parsed.data.gameType, parsed.data.displayMode ?? 'tv');
    const summary = await getRoomSummary(room.code, await getConnectedUserIds(room.code));
    res.status(201).json({ room: summary });
  } catch (err) {
    if (err instanceof RoomError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    next(err);
  }
});

// No requireAuth -- lets the "join by code" box on a marketing page find
// which lobby page to send an unauthenticated visitor to (so they land on
// the guest-entry form) without forcing sign-in just to look up a code.
// Reveals nothing a room code doesn't already imply.
roomsRouter.get('/:code/lookup', async (req, res, next) => {
  const code = normalizeRoomCode(req.params.code);
  try {
    // An event's shared code (GameEvent.roomCode) stands for its open rooms,
    // one per game: with one open it is that room, with several the page
    // asks which game.
    const event = getEventByRoomCode(code);
    if (event) {
      const rooms = await openRoomsForEventCode(event);
      if (rooms.length === 0) throw new RoomError('ROOM_NOT_FOUND', 'No room with that code.', 404);
      if (rooms.length === 1) {
        res.json({ gameType: rooms[0].gameType, code: rooms[0].code });
        return;
      }
      res.json({ rooms });
      return;
    }
    const gameType = await getRoomGameType(code);
    res.json({ gameType, code });
  } catch (err) {
    if (err instanceof RoomError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    next(err);
  }
});

// No requireActiveAccess here, on purpose. The host's access covers the
// room: startRoom and restartRoom check the host (assertHostMayStart) every
// time a game begins, and that is the paywall. Checking the joiner as well
// meant a friend signed in to their own account was turned away with "your
// free trial has ended" from a room the host had paid for (or redeemed
// BAHJAHSND for), while the same friend joining as a guest walked straight
// in. A signed-in player now joins on the same terms as a guest.
roomsRouter.post('/:code/join', requireAuth, async (req, res, next) => {
  const code = normalizeRoomCode(req.params.code);
  try {
    await joinRoom(req.userId!, code);
    const summary = await getRoomSummary(code, await getConnectedUserIds(code));
    res.json({ room: summary });
  } catch (err) {
    if (err instanceof RoomError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    next(err);
  }
});

// No requireAuth -- this is how someone without a Bahjah account joins a
// game (any game type) from the lobby's QR/code screen: a nickname (+
// optional avatar) is enough to get a temporary account and a token. The
// token is short-lived (6h, see signGuestToken) so the guest naturally has
// to re-enter their name/avatar once it expires, instead of staying signed
// in indefinitely like a real account.
roomsRouter.post('/:code/guest-join', guestJoinRateLimit, async (req, res, next) => {
  const code = normalizeRoomCode(req.params.code);
  const parsed = guestJoinSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input.' },
    });
    return;
  }
  try {
    await assertGuestJoinable(code);
    const nickname = await uniqueDisplayName(code, parsed.data.nickname);
    const user = await createGuestUser(nickname, parsed.data.avatar ?? null);
    await joinRoom(user.id, code);
    const token = signGuestToken(user.id);
    const summary = await getRoomSummary(code, await getConnectedUserIds(code));
    res.status(201).json({ token, user, room: summary });
  } catch (err) {
    if (err instanceof RoomError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    next(err);
  }
});

// Public (no auth) so it can be used directly as an <img src> -- the room
// code is already shown in plain text in the lobby, so this reveals
// nothing a member wouldn't already share when inviting people.
roomsRouter.get('/:code/qr.svg', async (req, res, next) => {
  const code = normalizeRoomCode(req.params.code);
  try {
    const gameType = await getRoomGameType(code);
    // A private event's room opens in the event's language on the phone that
    // scans it (prefs-boot.js reads ?lang=).
    const eventLang = await getRoomEventLang(code);
    // Mafia's own surface lives at /mafia and reads the room off ?room=, so
    // its QR has to point there rather than at the shared lobby page. Asked
    // for explicitly with ?target=game, so every existing caller keeps the
    // lobby URL it already expects.
    const origin = `${req.protocol}://${req.get('host')}`;
    // Who Am I?'s big screen also shows a code for the host's own phone,
    // which opens the host panel (?target=panel).
    const joinUrl =
      req.query.target === 'game' && gameType === 'mafia'
        ? `${origin}/mafia?room=${encodeURIComponent(code)}`
        : req.query.target === 'panel' && gameType === 'who-am-i'
          ? `${origin}/who-am-i-lobby.html?code=${encodeURIComponent(code)}&panel=1`
          : `${origin}/${gameType}-lobby.html?code=${encodeURIComponent(code)}${eventLang ? `&lang=${eventLang}` : ''}`;
    // Welcome to a Saudi Home draws its code in ink on paper, inside its own
    // card, so it has no quiet zone of its own.
    const svg = await QRCode.toString(
      joinUrl,
      gameType === 'saudi-home'
        ? { type: 'svg', margin: 0, width: 220, color: { dark: '#2B1C13', light: '#FBF5EA' } }
        : { type: 'svg', margin: 1, width: 220 }
    );
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'no-store');
    res.send(svg);
  } catch (err) {
    if (err instanceof RoomError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    next(err);
  }
});

roomsRouter.get('/:code', requireAuth, async (req, res, next) => {
  const code = normalizeRoomCode(req.params.code);
  try {
    const member = await isRoomMember(code, req.userId!);
    if (!member) {
      res.status(403).json({ error: { code: 'NOT_A_MEMBER', message: 'Join this room before viewing it.' } });
      return;
    }
    const summary = await getRoomSummary(code, await getConnectedUserIds(code));
    res.json({ room: summary });
  } catch (err) {
    if (err instanceof RoomError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    next(err);
  }
});
