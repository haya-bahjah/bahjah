// 'saudi-home' (Hayakom / Welcome to a Saudi Home) started as a private-event
// game opened from an event link (see apps/server/src/modules/events); it is
// now also listed in the public games suite.
export type GameType = 'trivia' | 'mafia' | 'knows-you-best' | 'fabrication' | 'auction' | 'insan-hayawan-jamad' | 'saudi-home' | 'malarkey' | 'for-or-against' | 'who-am-i' | 'majlisak';

export const GAME_TYPES: GameType[] = ['trivia', 'mafia', 'knows-you-best', 'fabrication', 'auction', 'insan-hayawan-jamad', 'saudi-home', 'malarkey', 'for-or-against', 'who-am-i', 'majlisak'];

export const GAME_PLAYER_LIMITS: Record<GameType, { min: number; max: number }> = {
  // Two is the real floor: one question, two answers, a winner. The ceiling
  // is deliberately high and deliberately unadvertised -- the public copy
  // says "2 or more players" and nothing on the site names this number. A
  // room only ever learns it by filling up, at which point assertRoomHasSpace
  // refuses the next join with TOO_MANY_PLAYERS.
  trivia: { min: 2, max: 150 },
  // Five is the rules document's stated minimum for a standard match. The
  // ceiling is not a rule -- the document asks for the old cap to be
  // removed for "a larger or effectively unlimited number of players", and
  // the Mafia count scales by formula with no upper bound (see
  // defaultMafiaCount). This number is only the practical ceiling: every
  // state broadcast is redacted once per viewer, and the night's private
  // threads grow with the square of the table. Fifty is comfortably past
  // anything the document's table covers and can go higher on request.
  mafia: { min: 5, max: 50 },
  'knows-you-best': { min: 3, max: 12 },
  // Two is the owner's floor (lowered from three): with two players the game
  // tops the board up with its own planted lies (pickDecoys in the engine),
  // so each vote is still among several options and nobody is left with a
  // coin flip. Twenty is the owner's ceiling: every player adds an option to
  // the board, so the TV's vote and reveal screens get denser as the room
  // grows, and a phone scrolls.
  fabrication: { min: 2, max: 20 },
  // The spec's 3-10. Three is the floor an auction needs: with two players
  // one bid and one pass ends it, and nobody is ever outbid. The ceiling is
  // the bidding rotation -- every extra player is another turn to sit
  // through before the round reaches its answer phase.
  auction: { min: 3, max: 10 },
  // The spec's 3-8. Three is the floor the scoring needs: with two players
  // every answer is either unique or shared, and "unique" stops meaning
  // anything. Eight is where the scoring screen stops fitting -- it shows
  // every player's five answers side by side, and the room reads all of it.
  'insan-hayawan-jamad': { min: 3, max: 8 },
  // An event's own maxPlayers replaces this ceiling (see roomPlayerLimits).
  'saudi-home': { min: 1, max: 12 },
  // تخاريف. Three is the owner's floor: with two players each story is two
  // lines long, one of them your own. Ten is the spec's ceiling -- ten
  // stories of ten lines is already a long reveal for one evening.
  malarkey: { min: 3, max: 10 },
  // مع أو ضد. Two is the spec's floor: one For, one Against, and a debate.
  // Fifty is a practical ceiling: every player is a token on the big screen.
  'for-or-against': { min: 2, max: 50 },
  'who-am-i': { min: 2, max: 30 },
  majlisak: { min: 2, max: 50 },
};

// Whether the host is counted as a player for GAME_PLAYER_LIMITS. No game
// counts its host any more: each one's host creates, monitors and controls
// the room from the big screen without ever playing, so a room needs at
// least `min` *non-host* members before it can start. knows-you-best's entry
// is only a fallback default -- the real, per-room answer lives in that
// room's saved KnowsYouBestRoomConfig and is read directly by
// rooms/service.ts's startRoom(), not from this map.
export const GAME_HOST_PLAYS: Record<GameType, boolean> = {
  trivia: false,
  // The host runs Mafia from the big screen and is never dealt a card, so
  // they stay on the lobby page and the host console takes over there --
  // same arrangement as trivia and knows-you-best.
  mafia: false,
  'knows-you-best': false,
  // Same arrangement as the other three: the host runs the room from the big
  // screen and never submits a fabrication or a vote. A host who played would
  // also be the one person who could not be fooled, since they would be
  // reading the reveal on the television in front of them.
  fabrication: false,
  // The host runs the auction from the big screen and never bids. They do
  // have a job here that the other games' hosts do not: at the end of the
  // answer phase they are the one who rules on which answers count.
  auction: false,
  // The host runs the board from the big screen. They do not write answers:
  // every answer goes up on that screen as it arrives, so a host who played
  // would be the one person able to read the room before submitting.
  'insan-hayawan-jamad': false,
  // The host's screen is the shared display; everybody else answers on a phone.
  'saudi-home': false,
  // The default only. Malarkey's host can switch "Host plays too" on in the
  // lobby, which turns the room phone-only and seats them like anybody else
  // -- rooms/service.ts answers from the room's displayMode for this game.
  malarkey: false,
  // The default only; "Host plays too" in the lobby seats the host.
  'for-or-against': false,
  // The host sees the answer, so never plays.
  'who-am-i': false,
  // "Host plays too" is a per-room choice (displayMode), so false here.
  majlisak: false,
};

export type RoomStatus = 'lobby' | 'in-progress' | 'ended';

export interface RoomMemberSummary {
  userId: string;
  displayName: string;
  avatar: string | null;
  isHost: boolean;
  isReady: boolean;
  connected: boolean;
  // A practice bot the host added to fill out a short room. Clients label
  // these so nobody at the table mistakes one for a person who has not
  // joined yet.
  isBot: boolean;
}

export type RoomDisplayMode = 'phone' | 'tv';

// Which Bahjah build opened the room. Orthogonal to RoomDisplayMode above,
// and the two are easy to confuse: displayMode is the room's *shape* (is the
// creator a player, or a passive screen), while this is the *software* the
// creator is running. A laptop plugged into a television is displayMode 'tv'
// with client 'web'; a packaged Samsung app is displayMode 'tv' with client
// 'tv-tizen'. Overloading displayMode for this would lose exactly the
// distinction it exists to draw.
//
// Self-reported by the client, and deliberately so. A packaged app's
// user-agent says little about which store it came from, and nothing here
// grants any privilege -- a room that claims to be a television gets no
// different treatment -- so there is nothing to gain by lying, and the worst
// case is a skewed graph on the admin dashboard.
export type RoomClient =
  | 'web'
  | 'tv-tizen'
  | 'tv-webos'
  | 'tv-androidtv'
  | 'tv-tvos'
  | 'tv-firetv';

export const ROOM_CLIENTS: RoomClient[] = [
  'web',
  'tv-tizen',
  'tv-webos',
  'tv-androidtv',
  'tv-tvos',
  'tv-firetv',
];

// Stored as a plain string rather than a Prisma enum: the set of TV
// platforms is not settled (Amazon alone is mid-migration from Fire OS to
// Vega), and a string takes a new platform without a migration. The list
// above is the contract, enforced at the API boundary.
export const DEFAULT_ROOM_CLIENT: RoomClient = 'web';

export interface RoomSummary {
  code: string;
  gameType: GameType;
  status: RoomStatus;
  // 'phone': the creator plays and every screen is drawn on the phones.
  // 'tv': the creator's screen is a passive display and is not a player.
  displayMode: RoomDisplayMode;
  // Who moves the room on *once it is running* -- the between-rounds
  // controls a game gives one person. For the games that hand those to a
  // player it is the first player to join; for Mafia it is the host at the
  // console. Null while nobody has joined yet.
  //
  // Not who presses Start: that is starterId below. The two used to be the
  // same value, which is what made Trivia and Knows You Best begin from the
  // first player's phone while Mafia began from the host's screen.
  controllerId: string | null;
  // Who presses Start. Always the room's creator, in every game -- one rule,
  // so a host who sets up any Bahjah game knows the room is theirs to begin.
  // Null if the room somehow has no host member.
  starterId: string | null;
  // Whether the creator is one of the players in *this* room. Games answer
  // this statically (GAME_HOST_PLAYS), except the ones that offer a display
  // choice, where it follows displayMode. Sent so the lobby never has to
  // work it out from the game name.
  hostPlays: boolean;
  // The private event this room was opened for, or null for an ordinary room.
  // An event room is shown in the event's language and takes up to
  // maxPlayers players instead of the game's usual limit.
  event?: {
    id: string;
    title: { en: string; ar: string };
    lang: 'en' | 'ar';
    maxPlayers: number;
  } | null;
  members: RoomMemberSummary[];
}
