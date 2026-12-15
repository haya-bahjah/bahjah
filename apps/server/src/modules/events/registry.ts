import type { GameType } from '@bahjah/shared';
import type { TriviaQuestion } from '../games/trivia/questionBank';
import { ALMUHAIDIB_CATEGORY, ALMUHAIDIB_DECKS, ALMUHAIDIB_TRIVIA } from './almuhaidibTrivia';

// Private event games: a game opened from a link handed out for one event.
//
// Welcome to a Saudi Home runs as an event (gameType 'saudi-home'), playing
// that game's own content bank (games/saudiHome/content.ts). Its public, paid
// way in is Hayakom (hayakom.html), an ordinary room that is not an event.
// The Almuhaidib event offers three ordinary games -- Trivia on its own
// questions, Auction and Knows You Best -- from one page.
//
// Whoever opens the link gets a room of their own -- several groups at one
// event can each run a game at the same time -- and that room is stamped with
// the event's id (Room.eventId), which is what the rest of the server reads to
// give it the event's rules:
//
//   - its player limits, in place of the game's usual ones
//     (rooms/service.ts roomPlayerLimits);
//   - a free start: nobody needs a Day Pass to begin or replay it
//     (rooms/service.ts assertHostMayStart).
//
// The link key is the secret. It is not listed anywhere on the site, and
// removing an event from EVENTS turns its link off; rooms already open keep
// running under the ordinary rules from then on.
// One of the games an event's page offers. Most events offer one; the
// Almuhaidib event offers three, each opening a room of its own.
export interface EventGame {
  gameType: GameType;
  // Override GAME_PLAYER_LIMITS[gameType] for the event's rooms of this game.
  // minPlayers is optional: left out, the game's own floor stands.
  maxPlayers: number;
  minPlayers?: number;
  // Trivia only: the event's own question set. When present, it is the whole
  // pool for the event's Trivia rooms, and the host's category picker is
  // replaced by a fixed category (trivia/config.ts, trivia-lobby-config.js).
  // `decks`, when given, splits the questions into whole games (lists of
  // ids) played in turn, so questions that give each other away never share
  // a game (games/trivia/engine.ts, pickEventDeck).
  triviaBank?: { title: { en: string; ar: string }; questions: TriviaQuestion[]; decks?: string[][] };
  // The fixed code this game's room is stored under, for an event whose rooms
  // all show one branded code (GameEvent.roomCode). Every room needs a code of
  // its own, so each game keeps a hidden letter after the shared one: an
  // event can have one open room per game, and opening the game again
  // replaces it (rooms/service.ts, claimEventRoomCode). Five characters, so
  // the four-letter random codes can never take it.
  roomCode?: string;
  // Auction only: the lots' language a room of this game starts with (the
  // host can still change it in the lobby). In an event whose players pick
  // their own language (lang 'both'), every screen starts the game in it and
  // anyone may switch theirs during play, the lots included
  // (games/auction/config.ts, auctionRoomDefaults).
  auctionLanguage?: 'en' | 'ar';
  // Knows You Best only: the prompt categories the event's rooms may play
  // (names from KYB_BUILTIN_CATEGORIES). Left out, all of them. A workplace
  // event leaves out 'For Close Ones Only', whose prompts are written for
  // friends and family, not colleagues.
  kybCategories?: string[];
}

export interface GameEvent {
  id: string;
  // The last path segment of the private link: bahjah.com/event/<linkKey>.
  // An event may also have a short address of its own (see index.ts).
  linkKey: string;
  games: EventGame[];
  // Shown on the event's landing page and the lobby.
  title: { en: string; ar: string };
  // The client's logo, drawn in place of the title on the event's page:
  // `src` for the dark theme, `srcLight` (dark ink) for the light one.
  logo?: { src: string; srcLight: string };
  // The one code every room of the event shows (on the big screen, in the
  // short link), in place of its own. Typed at bahjah.com/play or opened as
  // bahjah.com/j/<roomCode>, it finds the event's open rooms and asks which
  // game when more than one is open. Its games each set their own
  // EventGame.roomCode, starting with this one.
  roomCode?: string;
  // Keep a leaderboard across the event's games (events/leaderboard.ts):
  // every finished game is recorded, and bahjah.com/<linkKey>/leaderboard
  // ranks the players. Only games from `since` on are shown (rehearsals stay
  // on record, out of sight; ?all=1 on the page shows them too).
  leaderboard?: { since?: string };
  // The language every screen of the event's rooms is shown in, or 'both':
  // the page opens in the visitor's language and every player can switch on
  // their own phone, as in an ordinary room.
  lang: 'en' | 'ar' | 'both';
  // The event's own page (e.g. '/almuhaidib'). When set, the host's screen
  // sends its back arrow and "back to games" links there instead of to the
  // public site. Leave it unset for an event whose link must stay secret:
  // it reaches every player's phone in the room summary.
  homePath?: string;
}

const EVENTS: GameEvent[] = [
  {
    // October 14, 2026. Stays live until it is taken out of this list.
    id: 'saudi-home-oct14',
    linkKey: 'saudi-home-Rk7pQ2vXm9Ld',
    games: [{ gameType: 'saudi-home', maxPlayers: 12 }],
    title: { en: 'Welcome to a Saudi Home', ar: 'حياكم في بيت سعودي' },
    lang: 'en',
  },
  {
    // Al Muhaidib Group's corporate event, January 14, 2027, at
    // bahjah.com/almuhaidib. Stays live until the owner asks to take it down
    // (remove this entry). Bahjah branding until the client's arrives.
    id: 'almuhaidib-2027',
    linkKey: 'almuhaidib',
    games: [
      {
        gameType: 'trivia',
        minPlayers: 2,
        maxPlayers: 25,
        triviaBank: { title: ALMUHAIDIB_CATEGORY, questions: ALMUHAIDIB_TRIVIA, decks: ALMUHAIDIB_DECKS },
        roomCode: 'MHDBT',
      },
      { gameType: 'auction', minPlayers: 3, maxPlayers: 25, roomCode: 'MHDBA', auctionLanguage: 'ar' },
      {
        gameType: 'knows-you-best',
        minPlayers: 3,
        maxPlayers: 25,
        roomCode: 'MHDBK',
        kybCategories: ['Break the Ice', 'Imagine If'],
      },
    ],
    title: { en: 'Al Muhaidib Group', ar: 'مجموعة المهيدب' },
    logo: { src: '/assets/logos/almuhaidib-logo.png', srcLight: '/assets/logos/almuhaidib-logo-ink.png' },
    lang: 'both',
    homePath: '/almuhaidib',
    roomCode: 'MHDB',
    // From midnight in Riyadh on the event's day.
    leaderboard: { since: '2027-01-14T00:00:00+03:00' },
  },
];

export function getEventByLinkKey(linkKey: string): GameEvent | null {
  return EVENTS.find((e) => e.linkKey === linkKey) ?? null;
}

export function getEventById(id: string | null | undefined): GameEvent | null {
  if (!id) return null;
  return EVENTS.find((e) => e.id === id) ?? null;
}

// The event's entry for one game, or null when the room is not an event room
// (or its event no longer offers that game).
export function getEventGame(eventId: string | null | undefined, gameType: GameType): EventGame | null {
  return getEventById(eventId)?.games.find((g) => g.gameType === gameType) ?? null;
}

// The single language an event's screens are fixed to, or null when players
// choose their own.
export function eventFixedLang(event: GameEvent | null): 'en' | 'ar' | null {
  return event && event.lang !== 'both' ? event.lang : null;
}

// The event whose shared room code this is (GameEvent.roomCode), if any.
export function getEventByRoomCode(code: string): GameEvent | null {
  return EVENTS.find((e) => e.roomCode === code) ?? null;
}

// Every code an event reserves: its shared code and each game's own. The
// random room codes skip these.
export function isReservedRoomCode(code: string): boolean {
  return EVENTS.some((e) => e.roomCode === code || e.games.some((g) => g.roomCode === code));
}
