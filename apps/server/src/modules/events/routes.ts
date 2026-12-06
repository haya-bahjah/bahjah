import { Router } from 'express';
import { GAME_PLAYER_LIMITS } from '@bahjah/shared';
import { signGuestToken, verifyAuthToken } from '../auth/jwt';
import { createGuestUser, getUserById } from '../auth/service';
import { createRoomRateLimit } from '../../middleware/rateLimit';
import { getConnectedUserIds } from '../rooms/presence';
import { createRoom, findOpenEventRoom, getRoomSummary, RoomError } from '../rooms/service';
import { eventFixedLang, getEventByLinkKey } from './registry';
import { getEventLeaderboard } from './leaderboard';

export const eventsRouter = Router();

// The landing page asks this before showing anything, so a mistyped or
// retired link says so instead of offering a button that cannot work.
eventsRouter.get('/:linkKey', (req, res) => {
  const event = getEventByLinkKey(req.params.linkKey);
  if (!event) {
    res.status(404).json({ error: { code: 'EVENT_NOT_FOUND', message: 'This event link is not active.' } });
    return;
  }
  // gameType and maxPlayers describe the event's first game, for pages
  // written when an event had only one (saudi-home-lobby.html).
  const [first] = event.games;
  res.json({
    event: {
      title: event.title,
      logo: event.logo ?? null,
      // The one code every room of the event shows, for the page's join steps.
      roomCode: event.roomCode ?? null,
      // Whether bahjah.com/<linkKey>/leaderboard exists for it.
      leaderboard: Boolean(event.leaderboard),
      lang: event.lang,
      gameType: first.gameType,
      maxPlayers: first.maxPlayers,
      games: event.games.map((g) => ({
        gameType: g.gameType,
        minPlayers: g.minPlayers ?? GAME_PLAYER_LIMITS[g.gameType].min,
        maxPlayers: g.maxPlayers,
      })),
    },
  });
});

// The event's leaderboard (events/leaderboard.ts), for
// bahjah.com/<linkKey>/leaderboard. Open to anyone with the link, like the
// event page. ?all=1 counts games from before the event's start too.
eventsRouter.get('/:linkKey/leaderboard', async (req, res, next) => {
  const event = getEventByLinkKey(req.params.linkKey);
  if (!event || !event.leaderboard) {
    res.status(404).json({ error: { code: 'EVENT_NOT_FOUND', message: 'This event link is not active.' } });
    return;
  }
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ event: { title: event.title, logo: event.logo ?? null, lang: event.lang }, leaderboard: await getEventLeaderboard(event, req.query.all === '1') });
  } catch (err) {
    next(err);
  }
});

// Opens a new room for the event, of the game named in the body's gameType --
// or of its first game when the body names none, as the one-game event page
// sends it. No account needed and no pass: whoever has
// the link may host, which is the whole point of handing it out. Someone
// already signed in hosts as themselves; anyone else gets a guest identity
// for the room's screen, the same short-lived kind a player gets by scanning
// the code, and the token to go with it.
//
// Auth is optional here rather than required, so it is read by hand: a stale
// or broken token just means "not signed in", never an error.
eventsRouter.post('/:linkKey/rooms', createRoomRateLimit, async (req, res, next) => {
  const event = getEventByLinkKey(req.params.linkKey);
  if (!event) {
    res.status(404).json({ error: { code: 'EVENT_NOT_FOUND', message: 'This event link is not active.' } });
    return;
  }
  const asked = typeof req.body?.gameType === 'string' ? req.body.gameType : null;
  const game = asked ? event.games.find((g) => g.gameType === asked) : event.games[0];
  if (!game) {
    res.status(400).json({ error: { code: 'GAME_NOT_IN_EVENT', message: 'This event does not offer that game.' } });
    return;
  }
  try {
    let hostId: string | null = null;
    const header = req.headers.authorization;
    const bearer = header?.startsWith('Bearer ') ? header.slice(7) : null;
    if (bearer) {
      try {
        const userId = verifyAuthToken(bearer).sub;
        if (userId && (await getUserById(userId))) hostId = userId;
      } catch {
        hostId = null;
      }
    }

    let guest: { token: string; user: Awaited<ReturnType<typeof createGuestUser>> } | null = null;
    if (!hostId) {
      // The host is the room's screen, not a player, so this name is only
      // ever seen in the lobby's "hosted by" line.
      const user = await createGuestUser(event.title[eventFixedLang(event) ?? 'en'], null);
      hostId = user.id;
      guest = { token: signGuestToken(user.id), user };
    }

    // A game with a fixed code has one room at a time. Its own host pressing
    // the game again (a reload, a trip back to the event page) goes back to
    // that room rather than ending it; anyone else opens a fresh one, which
    // takes the code over (rooms/service.ts, claimEventRoomCode).
    const open = game.roomCode ? await findOpenEventRoom(game.roomCode) : null;
    const room = open && open.hostId === hostId ? open : await createRoom(hostId, game.gameType, 'tv', event.id);
    const summary = await getRoomSummary(room.code, await getConnectedUserIds(room.code));
    res.status(201).json({ room: summary, ...(guest ? { token: guest.token, user: guest.user } : {}) });
  } catch (err) {
    if (err instanceof RoomError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    next(err);
  }
});
