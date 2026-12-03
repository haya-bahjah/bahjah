// عارفكم: رحلة عنيزة (+ مين أنا؟) -- a private custom game for one client,
// played at bahjah.com/event/onaizah2026.
//
// Everything a player is asked, and every answer, lives here rather than in
// an admin screen: the client chose a minimal admin, and this is the
// questionnaire they supplied, reviewed with them question by question. The
// original wording of every answer is kept exactly as written; `n` is the
// category the client approved (nuanced / conditional answers are MAYBE).
//
// None of this is ever sent to a browser wholesale. The routes hand out one
// photo, or one question and one participant, at a time, and only reveal an
// answer once the player has locked in a guess for it.

export type Answer = 'YES' | 'NO' | 'MAYBE';

// Every player row is stamped with this, and every query filters on it.
// Changing it clears the game: rows under any other id are deleted by the
// sweep in routes.ts, and their phones are sent back to the name screen.
// History: 'onaizah2026' (first tests) -> 'onaizah2026-live' -> '-v3' ->
// this, each time at the client's request to clear all players (2026-12-02,
// 2026-12-02, 2026-12-03).
export const GAME_ID = 'onaizah2026-v4';
export const LINK_KEY = 'onaizah2026';

// The game is live until the client asks for it to be taken down. Flipping
// this to false closes the link: the page shows a "closed" notice and every
// API call answers 410.
export const GAME_OPEN = true;

export const TITLE = 'عارفكم: رحلة عنيزة';

export const POINTS = { photo: 10, prediction: 1 } as const;

export interface Participant {
  id: string;
  name: string;
  // Opaque file key under apps/server/data/onaizah/<photoKey>.jpg. Unrelated
  // to the participant's id or name on purpose: in Round 1 the photo URL must
  // not tell a curious player whose photo it is.
  photoKey: string;
  // Where small crops of the photo (the round frames, avatars, thumbnails)
  // should centre, as a CSS object-position. Only for photos whose face is
  // far from the middle; the default is the centre. Never sent in Round 1,
  // where it could hint at whose photo is on screen.
  focus?: string;
}

// Questionnaire order. Every participant is a woman.
export const PARTICIPANTS: Participant[] = [
  { id: 'p1', name: 'فاطمة', photoKey: '43e0f275f14d14f2' },
  { id: 'p2', name: 'مها', photoKey: 'd2cc3fa10a2725f8' },
  { id: 'p3', name: 'أسماء', photoKey: 'f35bb5ca838d9abe' },
  { id: 'p4', name: 'علا', photoKey: '7be2c1d10743ce48' },
  { id: 'p5', name: 'هاجر', photoKey: 'cbf063eccc3022c8' },
  { id: 'p6', name: 'عبير', photoKey: '477352cbfe45af36', focus: '50% 0%' },
  { id: 'p7', name: 'أنوار', photoKey: '3180c380dfd18b34' },
  // Tall, narrow photo with her face near the top.
  { id: 'p8', name: 'مي', photoKey: 'd7e63a6e1a96de3c', focus: '50% 8%' },
];

// The order the childhood photos come up in Round 1. Deliberately not the
// order the names are listed in, or the answer would be "the next name along".
// The same for every player, so nobody's round is easier than anyone else's.
export const PHOTO_ORDER: string[] = ['p5', 'p2', 'p8', 'p3', 'p7', 'p1', 'p6', 'p4'];

// The order the participants come up under every Round 2 question.
export const PARTICIPANT_ORDER: string[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];

// The 26 questions, reworded in the feminine (approved by the client).
export const QUESTIONS: string[] = [
  'هل تفضلين الشاي على القهوة؟',
  'هل تعرفين تطبخين؟',
  'هل تحبين تجربين الأكل الغريب؟',
  'هل قد درستِ برا؟',
  'هل تحبين الحلويات أكثر من الموالح؟',
  'هل تحبين التسوق؟',
  'هل تحبين الرياضة؟',
  'هل ما تستغنين عن الجوال؟',
  'هل تحبين التصوير؟',
  'هل تحبين السهر؟',
  'هل أنتِ مرتبة؟',
  'هل تحبين التخطيط؟',
  'هل تتوترين بسرعة؟',
  'هل أنتِ هادية غالباً؟',
  'هل تحبين التجمعات؟',
  'هل تفضلين الجلوس في البيت؟',
  'هل تحبين البر؟',
  'هل تحتفظين بأشياء قديمة؟',
  'هل تنسين أغراضك كثير؟',
  'هل تحبين تجربة أشياء جديدة؟',
  'هل أنتِ تنافسية في الألعاب؟',
  'هل ممكن تغشين إذا محد ينتبه؟',
  'هل ممكن تتأخرين عن موعد؟',
  'هل ممكن تغيرين خطتك في آخر لحظة؟',
  'هل ممكن تعيشين بدون مواقع التواصل؟',
  'هل ممكن تأكلين نفس الوجبة عدة أيام؟',
];

type Row = [original: string, normalized: Answer];
const Y = (o = 'نعم'): Row => [o, 'YES'];
const N = (o = 'لا'): Row => [o, 'NO'];
const M = (o: string): Row => [o, 'MAYBE'];

// ANSWERS[participantId][questionIndex]. Matched to the questions by their
// text, not by the numbers each participant wrote: عبير's and مي's lists are
// numbered off by one (a blank or skipped number, ending at 27). علا wrote
// answers only, in question order. Decisions on borderline answers were
// made by the client:
//   مي Q2 "ايه بس ما احب" YES · Q4 "لا بس اشتغلت" NO · Q11 "اتوقع اي" MAYBE ·
//   Q24 "لاااااا نادرا" NO.
const ANSWERS: Record<string, Row[]> = {
  // فاطمة
  p1: [
    N(), Y(), N(), N(), N(), Y(), N(), N(), N(), N(),
    Y(), Y(), Y(), Y(), N(), Y(), Y(), Y(), Y(), N(),
    Y(), N(), N(), M('ممكن'), N(), Y(),
  ],
  // مها
  p2: [
    N(), M('شوي'), M('على حسب الاكله'), N(), N(), M('حسب المزاج'), Y(), N(), N(), Y(),
    M('احاول'), N(), N(), Y(), Y(), Y(), N(), Y(), N(), Y(),
    M('احيانا'), Y(), Y(), Y(), M('ممكن بس افضل العيش معها'), Y(),
  ],
  // أسماء
  p3: [
    Y(), Y(), N(), N(), N(), Y(), N(), Y(), Y(), Y(),
    Y(), Y(), Y(), Y(), Y(), Y(), N(), Y(), Y(), N(),
    N(), Y(), Y(), Y(), N(), Y(),
  ],
  // علا
  p4: [
    N(), N(), Y(), N(), N(), N(), Y(), Y(), Y(), Y(),
    Y(), Y(), N(), N(), Y(), Y(), Y(), Y(), N(), N(),
    Y(), Y(), N(), N(), Y(), Y(),
  ],
  // هاجر
  p5: [
    N(), N(), N(), N(), N(), N(), Y('ايه'), N(), Y('ايه'), Y('ايه'),
    N(), N(), N(), Y('ايه'), N(), Y('ايه'), N(), Y('ايه'), Y('ايه'), N(),
    N(), N(), N(), Y('ايه'), Y('ايه'), Y('ايه'),
  ],
  // عبير
  p6: [
    N(), Y('ايه'), Y('ايه'), N(), N(), Y('ايه'), N(), Y('ايه'), N('لا لا لا'), N(),
    N(), Y('ايه'), N(), Y('ايه'), Y('ايه'), N(), N(), N(), N(), Y('ايه'),
    Y('للاسف ايه'), N(), N(), Y('ايه'), Y('ايه'), N(),
  ],
  // أنوار
  p7: [
    N(), Y(), N(), N(), N(), Y(), N(), Y(), N(), Y(),
    Y(), N(), N(), Y(), Y(), M('احيانا'), N(), Y(), Y(), Y(),
    N(), Y(), Y('طبعا'), Y(), N(), Y(),
  ],
  // مي
  p8: [
    N(), Y('ايه بس ما احب'), M('احيانا'), N('لا بس اشتغلت'), Y('اي'), M('عادي'), Y('اي مررره'), Y('ايه'), Y('اي'), N(),
    M('اتوقع اي'), Y('جدااا'), Y('اي'), N(), Y('ايه'), N(), N(), N(), Y('اي'), Y('ايه'),
    N(), N(), N(), N('لاااااا نادرا'), N(), N(),
  ],
};

export function answerFor(participantId: string, questionIndex: number): { original: string; normalized: Answer } {
  const row = ANSWERS[participantId]?.[questionIndex];
  if (!row) throw new Error(`No answer for ${participantId} Q${questionIndex + 1}`);
  return { original: row[0], normalized: row[1] };
}

export function participantById(id: string): Participant | undefined {
  return PARTICIPANTS.find((p) => p.id === id);
}

export const PHOTO_COUNT = PHOTO_ORDER.length; // 8
export const PREDICTION_COUNT = QUESTIONS.length * PARTICIPANT_ORDER.length; // 208
export const MAX_SCORE = PHOTO_COUNT * POINTS.photo + PREDICTION_COUNT * POINTS.prediction; // 288

// The client's structure: the game ends after Game 1 (the photo round plus
// questions 1-10). Each player may then choose to play Game 2 (questions
// 11-20), and after that Game 3 (the remaining 21-26). Each game has its own
// leaderboard. `start` is a 0-based question index.
export const GAMES = [
  { start: 0, count: 10 },
  { start: 10, count: 10 },
  { start: 20, count: 6 },
] as const;

// Fail at boot, not mid-game, if the content is ever edited into an
// inconsistent shape.
(function assertContent() {
  if (PARTICIPANTS.length !== 8) throw new Error('onaizah: expected 8 participants');
  if (QUESTIONS.length !== 26) throw new Error('onaizah: expected 26 questions');
  const ids = PARTICIPANTS.map((p) => p.id).sort().join();
  if ([...PHOTO_ORDER].sort().join() !== ids) throw new Error('onaizah: PHOTO_ORDER mismatch');
  if ([...PARTICIPANT_ORDER].sort().join() !== ids) throw new Error('onaizah: PARTICIPANT_ORDER mismatch');
  for (const p of PARTICIPANTS) {
    if (ANSWERS[p.id]?.length !== QUESTIONS.length) throw new Error(`onaizah: ${p.id} needs ${QUESTIONS.length} answers`);
  }
})();
