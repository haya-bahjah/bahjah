import { Router, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { createHash, randomBytes, randomInt } from 'crypto';
import path from 'path';
import { z } from 'zod';
import { prisma } from '../../../db/prisma';
import { requireAdmin } from '../../admin/middleware';
import {
  GAME_ID,
  GAME_OPEN,
  MAX_SCORE,
  PARTICIPANTS,
  PARTICIPANT_ORDER,
  PHOTO_COUNT,
  PHOTO_ORDER,
  POINTS,
  PREDICTION_COUNT,
  QUESTIONS,
  TITLE,
  answerFor,
  participantById,
  type Answer,
} from './content';

// عارفكم: رحلة عنيزة -- the player API behind bahjah.com/event/onaizah2026.
//
// Each player plays alone, at their own pace, on their own phone. Their
// progress is nothing but the guesses they have stored: the next photo is
// "how many photos have you answered", the next prediction is "how many
// predictions have you made", so a refresh, a closed tab or a dropped
// connection resumes exactly where they were.
//
// Scoring happens here and only here. A correct answer leaves the server only
// in the response to the guess that locks it in; the unique index on
// OnaizahGuess makes a second submission for the same item impossible, even
// from two taps racing each other.
export const onaizahRouter = Router();

const PEOPLE = PARTICIPANT_ORDER.length;

// The client's rule: a player who has not finished and has been inactive for
// 10 minutes is removed (answers and score deleted) and starts over. Finished
// players are never removed, so the final leaderboard keeps its scores.
export const IDLE_MS = 10 * 60 * 1000;

export async function purgeIdlePlayers(): Promise<number> {
  const { count } = await prisma.onaizahPlayer.deleteMany({
    where: {
      OR: [
        { gameId: GAME_ID, finishedAt: null, lastActiveAt: { lt: new Date(Date.now() - IDLE_MS) } },
        // Players from a cleared game (an earlier GAME_ID) are deleted
        // outright, with their answers.
        { gameId: { not: GAME_ID } },
      ],
    },
  });
  return count;
}

// Swept every minute so an abandoned game leaves the "between rounds"
// leaderboard and frees her name without waiting for her to come back.
const runPurge = () => {
  purgeIdlePlayers().catch((e) => console.error('onaizah: idle purge failed', e));
};
setInterval(runPurge, 60_000).unref();
// Once shortly after boot too, so a cleared game is empty as soon as a deploy lands.
setTimeout(runPurge, 10_000).unref();
const photoDir = path.resolve(__dirname, '../../../../data/onaizah');

// Generous: everybody at the gathering shares one WiFi address.
const joinRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'محاولات كثيرة، جرّبي بعد شوي.' } });
  },
});

const err = (res: Response, status: number, code: string, message: string, extra?: object) =>
  res.status(status).json({ error: { code, message, ...extra } });

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
const photoUrl = (participantId: string) => `/api/games/onaizah/photo/${participantById(participantId)!.photoKey}`;

// Folds a display name for duplicate checks: "سارة", "ساره" and " سارة "
// are the same person as far as a leaderboard reader is concerned.
function nameKey(name: string): string {
  return name
    .normalize('NFKC')
    .replace(/[ً-ٰٟـ]/g, '') // harakat, superscript alef, tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function cleanName(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F<>]/g, '').replace(/\s+/g, ' ').trim();
}

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const toArabicDigits = (n: number) => String(n).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)]);

// Closed: the link is off. Every player call answers 410.
function requireOpen(_req: Request, res: Response, next: NextFunction) {
  if (!GAME_OPEN) return err(res, 410, 'CLOSED', 'اللعبة انتهت.');
  next();
}

type Player = NonNullable<Awaited<ReturnType<typeof prisma.onaizahPlayer.findUnique>>>;
interface PlayerRequest extends Request {
  player?: Player;
}

async function requirePlayer(req: PlayerRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token || token.length > 100) return err(res, 401, 'NO_SESSION', 'سجّلي دخولك من جديد.');
  try {
    let player = await prisma.onaizahPlayer.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!player || player.gameId !== GAME_ID) return err(res, 401, 'NO_SESSION', 'سجّلي دخولك من جديد.');
    // Idle too long and not finished: her game is removed and she starts
    // over (the sweep below does the same for players who never come back).
    if (!player.finishedAt && Date.now() - player.lastActiveAt.getTime() > IDLE_MS) {
      await prisma.onaizahPlayer.deleteMany({ where: { id: player.id } });
      return err(res, 401, 'EXPIRED', 'انتهت لعبتك لأنك ما لعبتي آخر ١٠ دقايق. تقدرين تبدين من جديد.');
    }
    // Any request from her open page counts as activity (including the
    // leaderboard's own refresh), written at most every 30 seconds.
    if (Date.now() - player.lastActiveAt.getTime() > 30_000) {
      player = await prisma.onaizahPlayer.update({ where: { id: player.id }, data: { lastActiveAt: new Date() } });
    }
    req.player = player;
    next();
  } catch (e) {
    next(e);
  }
}

// The player's place in the game, derived from what they have answered.
async function progressOf(playerId: string) {
  const guesses = await prisma.onaizahGuess.findMany({
    where: { playerId },
    select: { round: true, participantId: true, selected: true },
  });
  const r1 = guesses.filter((g) => g.round === 1);
  const r2Count = guesses.length - r1.length;
  return {
    r1Count: r1.length,
    r2Count,
  };
}

function scoresOf(p: Player) {
  return { r1: p.r1Score, r2: p.r2Score, total: p.r1Score + p.r2Score };
}

async function stateFor(player: Player) {
  const prog = await progressOf(player.id);
  const r1Done = prog.r1Count >= PHOTO_COUNT;
  const done = r1Done && prog.r2Count >= PREDICTION_COUNT;
  const round = !r1Done ? 1 : done ? 'done' : 2;
  const questionIndex = Math.floor(prog.r2Count / PEOPLE);
  const participantIndex = prog.r2Count % PEOPLE;

  let current: unknown = null;
  if (round === 1) {
    current = { photoIndex: prog.r1Count, photoUrl: photoUrl(PHOTO_ORDER[prog.r1Count]) };
  } else if (round === 2) {
    const pid = PARTICIPANT_ORDER[participantIndex];
    current = {
      questionIndex,
      participantIndex,
      question: QUESTIONS[questionIndex],
      participant: { id: pid, name: participantById(pid)!.name, photoUrl: photoUrl(pid) },
    };
  }

  return {
    title: TITLE,
    player: { id: player.id, name: player.displayName, returnCode: player.returnCode },
    scores: scoresOf(player),
    // Names only. Which photo is whose is never sent ahead of a guess.
    participants: PARTICIPANTS.map((p) => ({ id: p.id, name: p.name })),
    totals: { photos: PHOTO_COUNT, questions: QUESTIONS.length, people: PEOPLE, predictions: PREDICTION_COUNT, maxScore: MAX_SCORE },
    progress: { round, r1Count: prog.r1Count, r2Count: prog.r2Count, questionIndex, participantIndex },
    current,
  };
}

const isUniqueViolation = (e: unknown) =>
  typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002';

// ---------------------------------------------------------------- public

onaizahRouter.get('/info', async (_req, res, next) => {
  try {
    if (!GAME_OPEN) return res.json({ open: false, title: TITLE });
    // Active in the last 10 minutes only (the client's choice).
    const playerCount = await prisma.onaizahPlayer.count({
      where: { gameId: GAME_ID, lastActiveAt: { gte: new Date(Date.now() - IDLE_MS) } },
    });
    res.json({ open: true, title: TITLE, playerCount });
  } catch (e) {
    next(e);
  }
});

// The photos: served by opaque key so the URL says nothing about whose it is.
onaizahRouter.get('/photo/:key', requireOpen, (req, res) => {
  const key = String(req.params.key);
  if (!/^[0-9a-f]{16}$/.test(key) || !PARTICIPANTS.some((p) => p.photoKey === key)) return res.status(404).end();
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.sendFile(path.join(photoDir, `${key}.jpg`));
});

const joinSchema = z.object({ name: z.string() });

// Typed codes may come in Arabic-Indic or Persian digits; compare as ASCII.
const asciiDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/\D/g, '');

const MAX_RESUME_FAILS = 10;
const resumeSchema = z.object({ name: z.string().max(100), code: z.string().max(20) });

// "I already joined on another browser": name + return code hands the player a
// fresh session for her existing game. The old browser is signed out (its
// token no longer matches) and lands back on the name screen.
//
// Four digits is a small space, so guessing is capped twice over: per address
// (joinRateLimit, shared with /join) and per name (MAX_RESUME_FAILS).
onaizahRouter.post('/resume', requireOpen, joinRateLimit, async (req, res, next) => {
  const parsed = resumeSchema.safeParse(req.body);
  if (!parsed.success) return err(res, 400, 'BAD_CODE', 'الاسم أو الرمز غير صحيح.');
  const key = nameKey(cleanName(parsed.data.name));
  const code = asciiDigits(parsed.data.code);
  try {
    const player = await prisma.onaizahPlayer.findUnique({ where: { gameId_nameKey: { gameId: GAME_ID, nameKey: key } } });
    if (!player || !player.returnCode) return err(res, 400, 'BAD_CODE', 'الاسم أو الرمز غير صحيح.');
    if (!player.finishedAt && Date.now() - player.lastActiveAt.getTime() > IDLE_MS) {
      await prisma.onaizahPlayer.deleteMany({ where: { id: player.id } });
      return err(res, 400, 'EXPIRED', 'انتهت لعبتك لأنك ما لعبتي آخر ١٠ دقايق. ابدئي من جديد بنفس الاسم.');
    }
    if (player.resumeFails >= MAX_RESUME_FAILS) {
      return err(res, 429, 'LOCKED', 'محاولات كثيرة لهذا الاسم. كلّمي المشرفة تساعدك.');
    }
    if (code !== player.returnCode) {
      await prisma.onaizahPlayer.update({ where: { id: player.id }, data: { resumeFails: { increment: 1 } } });
      return err(res, 400, 'BAD_CODE', 'الاسم أو الرمز غير صحيح.');
    }
    const token = randomBytes(24).toString('base64url');
    const updated = await prisma.onaizahPlayer.update({
      where: { id: player.id },
      data: { tokenHash: hashToken(token), resumeFails: 0, lastActiveAt: new Date() },
    });
    res.json({ token, state: await stateFor(updated) });
  } catch (e) {
    next(e);
  }
});

onaizahRouter.post('/join', requireOpen, joinRateLimit, async (req, res, next) => {
  const parsed = joinSchema.safeParse(req.body);
  const name = parsed.success ? cleanName(parsed.data.name) : '';
  if (name.length < 1 || name.length > 24) return err(res, 400, 'BAD_NAME', 'اكتبي اسم من ١ إلى ٢٤ حرف.');
  const key = nameKey(name);

  const token = randomBytes(24).toString('base64url');
  try {
    const player = await prisma.onaizahPlayer.create({
      data: {
        gameId: GAME_ID,
        displayName: name,
        nameKey: key,
        tokenHash: hashToken(token),
        returnCode: String(randomInt(1000, 10000)),
      },
    });
    res.status(201).json({ token, state: await stateFor(player) });
  } catch (e) {
    if (!isUniqueViolation(e)) return next(e);
    // Taken: offer a couple of free variations.
    try {
      const taken = new Set(
        (await prisma.onaizahPlayer.findMany({ where: { gameId: GAME_ID }, select: { nameKey: true } })).map((p) => p.nameKey),
      );
      const suggestions: string[] = [];
      for (let n = 2; suggestions.length < 2 && n < 50; n++) {
        const s = `${name} ${toArabicDigits(n)}`;
        if (s.length <= 24 && !taken.has(nameKey(s))) suggestions.push(s);
      }
      err(res, 409, 'NAME_TAKEN', 'الاسم مستخدم، جرّبي اسم ثاني', { suggestions });
    } catch (e2) {
      next(e2);
    }
  }
});

// ---------------------------------------------------------------- player

onaizahRouter.use(['/me', '/photo-guess', '/predict', '/summary', '/leaderboard', '/breakdown'], requireOpen, requirePlayer);

onaizahRouter.get('/me', async (req: PlayerRequest, res, next) => {
  try {
    const player = await prisma.onaizahPlayer.update({ where: { id: req.player!.id }, data: { lastActiveAt: new Date() } });
    res.json({ state: await stateFor(player) });
  } catch (e) {
    next(e);
  }
});

const photoGuessSchema = z.object({ photoIndex: z.number().int().min(0).max(PHOTO_COUNT - 1), participantId: z.string().max(10) });

onaizahRouter.post('/photo-guess', async (req: PlayerRequest, res, next) => {
  const parsed = photoGuessSchema.safeParse(req.body);
  if (!parsed.success) return err(res, 400, 'VALIDATION_ERROR', 'Bad request.');
  const { photoIndex, participantId } = parsed.data;
  const player = req.player!;
  try {
    if (!participantById(participantId)) return err(res, 400, 'VALIDATION_ERROR', 'Unknown name.');
    const prog = await progressOf(player.id);
    // Only the photo the player is actually on can be answered: stops a stale
    // second tab or a replayed request from answering out of order.
    if (photoIndex !== prog.r1Count) return err(res, 409, 'OUT_OF_SYNC', 'Already answered.');
    // Every name stays available for every photo (the client's call): a name
    // guessed wrongly on one photo can still be the right answer on another.

    const actualId = PHOTO_ORDER[photoIndex];
    const isCorrect = participantId === actualId;
    const points = isCorrect ? POINTS.photo : 0;
    const [, updated] = await prisma.$transaction([
      prisma.onaizahGuess.create({
        data: { playerId: player.id, round: 1, questionIndex: -1, participantId: actualId, selected: participantId, isCorrect, points },
      }),
      prisma.onaizahPlayer.update({
        where: { id: player.id },
        data: { r1Score: { increment: points }, lastActiveAt: new Date() },
      }),
    ]);
    res.json({
      isCorrect,
      points,
      correct: { id: actualId, name: participantById(actualId)!.name },
      scores: scoresOf(updated),
    });
  } catch (e) {
    if (isUniqueViolation(e)) return err(res, 409, 'OUT_OF_SYNC', 'Already answered.');
    next(e);
  }
});

const predictSchema = z.object({
  questionIndex: z.number().int().min(0).max(QUESTIONS.length - 1),
  participantIndex: z.number().int().min(0).max(PEOPLE - 1),
  answer: z.enum(['YES', 'NO', 'MAYBE']),
});

onaizahRouter.post('/predict', async (req: PlayerRequest, res, next) => {
  const parsed = predictSchema.safeParse(req.body);
  if (!parsed.success) return err(res, 400, 'VALIDATION_ERROR', 'Bad request.');
  const { questionIndex, participantIndex, answer } = parsed.data;
  const player = req.player!;
  try {
    const prog = await progressOf(player.id);
    if (prog.r1Count < PHOTO_COUNT) return err(res, 409, 'OUT_OF_SYNC', 'Round 1 first.');
    if (questionIndex * PEOPLE + participantIndex !== prog.r2Count) return err(res, 409, 'OUT_OF_SYNC', 'Already answered.');

    const pid = PARTICIPANT_ORDER[participantIndex];
    const truth = answerFor(pid, questionIndex);
    const isCorrect = answer === truth.normalized;
    const points = isCorrect ? POINTS.prediction : 0;
    const finishing = prog.r2Count + 1 === PREDICTION_COUNT;
    const [, updated] = await prisma.$transaction([
      prisma.onaizahGuess.create({
        data: { playerId: player.id, round: 2, questionIndex, participantId: pid, selected: answer, isCorrect, points },
      }),
      prisma.onaizahPlayer.update({
        where: { id: player.id },
        data: { r2Score: { increment: points }, lastActiveAt: new Date(), ...(finishing ? { finishedAt: new Date() } : {}) },
      }),
    ]);
    res.json({
      isCorrect,
      points,
      correct: truth.normalized,
      original: truth.original,
      scores: scoresOf(updated),
      finished: finishing,
    });
  } catch (e) {
    if (isUniqueViolation(e)) return err(res, 409, 'OUT_OF_SYNC', 'Already answered.');
    next(e);
  }
});

// One question's results for this player -- only the people already answered.
onaizahRouter.get('/summary/:q', async (req: PlayerRequest, res, next) => {
  const q = Number.parseInt(String(req.params.q), 10);
  if (!(q >= 0 && q < QUESTIONS.length)) return err(res, 400, 'VALIDATION_ERROR', 'Bad question.');
  try {
    const guesses = await prisma.onaizahGuess.findMany({ where: { playerId: req.player!.id, round: 2, questionIndex: q } });
    const items = PARTICIPANT_ORDER.flatMap((pid) => {
      const g = guesses.find((x) => x.participantId === pid);
      if (!g) return [];
      const truth = answerFor(pid, q);
      return [{ id: pid, name: participantById(pid)!.name, photoUrl: photoUrl(pid), chosen: g.selected as Answer, correct: truth.normalized, original: truth.original, isCorrect: g.isCorrect }];
    });
    res.json({
      questionIndex: q,
      question: QUESTIONS[q],
      items,
      correctCount: items.filter((i) => i.isCorrect).length,
      wrongCount: items.filter((i) => !i.isCorrect).length,
      points: items.filter((i) => i.isCorrect).length * POINTS.prediction,
    });
  } catch (e) {
    next(e);
  }
});

// Ranks share on a tie and skip the next number: 1, 2, 2, 4.
function rank<T extends { score: number }>(rows: T[]): (T & { rank: number })[] {
  const sorted = [...rows].sort((a, b) => b.score - a.score);
  return sorted.map((r) => ({ ...r, rank: 1 + sorted.filter((o) => o.score > r.score).length }));
}

// stage=r1: everyone who has finished Round 1, by Round 1 score (shown between
// rounds). stage=final: everyone who has finished the whole game, by total.
// Players still mid-way are left out of each (the client's choice).
// Nobody's individual predictions are in here, only scores.
onaizahRouter.get('/leaderboard', async (req: PlayerRequest, res, next) => {
  const stage = req.query.stage === 'r1' ? 'r1' : 'final';
  try {
    const players = await prisma.onaizahPlayer.findMany({
      where: { gameId: GAME_ID, ...(stage === 'final' ? { finishedAt: { not: null } } : {}) },
      select: {
        id: true,
        displayName: true,
        r1Score: true,
        r2Score: true,
        finishedAt: true,
        createdAt: true,
        _count: { select: { guesses: { where: { round: 1 } } } },
      },
      orderBy: { createdAt: 'asc' },
    });
    const eligible = stage === 'r1' ? players.filter((p) => p._count.guesses >= PHOTO_COUNT) : players;
    const rows = rank(
      eligible.map((p) => ({
        name: p.displayName,
        me: p.id === req.player!.id,
        r1: p.r1Score,
        r2: p.r2Score,
        score: stage === 'r1' ? p.r1Score : p.r1Score + p.r2Score,
      })),
    );
    res.json({ stage, rows, playerCount: players.length });
  } catch (e) {
    next(e);
  }
});

// تفاصيل نتيجتي: the player's own answers, everything they have locked in.
onaizahRouter.get('/breakdown', async (req: PlayerRequest, res, next) => {
  try {
    const guesses = await prisma.onaizahGuess.findMany({ where: { playerId: req.player!.id } });
    const round1 = PHOTO_ORDER.flatMap((pid) => {
      const g = guesses.find((x) => x.round === 1 && x.participantId === pid);
      if (!g) return [];
      return [{ photoUrl: photoUrl(pid), correctName: participantById(pid)!.name, pickedName: participantById(g.selected)?.name ?? '', isCorrect: g.isCorrect }];
    });
    const round2 = QUESTIONS.flatMap((question, q) => {
      const items = PARTICIPANT_ORDER.flatMap((pid) => {
        const g = guesses.find((x) => x.round === 2 && x.questionIndex === q && x.participantId === pid);
        if (!g) return [];
        const truth = answerFor(pid, q);
        return [{ name: participantById(pid)!.name, chosen: g.selected, correct: truth.normalized, original: truth.original, isCorrect: g.isCorrect }];
      });
      return items.length ? [{ questionIndex: q, question, items, points: items.filter((i) => i.isCorrect).length }] : [];
    });
    res.json({ round1, round2 });
  } catch (e) {
    next(e);
  }
});

// ---------------------------------------------------------------- admin
// Deliberately small (the client asked for minimal admin): see who is playing
// and how far along, and remove a player -- for test runs and duplicates.
// Behind the same gate as every other admin page.

onaizahRouter.get('/admin/players', requireAdmin, async (_req, res, next) => {
  try {
    const players = await prisma.onaizahPlayer.findMany({
      where: { gameId: GAME_ID },
      select: {
        id: true,
        displayName: true,
        r1Score: true,
        r2Score: true,
        finishedAt: true,
        createdAt: true,
        lastActiveAt: true,
        returnCode: true,
        resumeFails: true,
        _count: { select: { guesses: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({
      open: GAME_OPEN,
      totals: { answers: PHOTO_COUNT + PREDICTION_COUNT, maxScore: MAX_SCORE },
      players: players.map((p) => ({
        id: p.id,
        name: p.displayName,
        r1: p.r1Score,
        r2: p.r2Score,
        total: p.r1Score + p.r2Score,
        answered: p._count.guesses,
        returnCode: p.returnCode,
        locked: p.resumeFails >= MAX_RESUME_FAILS,
        finished: Boolean(p.finishedAt),
        createdAt: p.createdAt,
        lastActiveAt: p.lastActiveAt,
      })),
    });
  } catch (e) {
    next(e);
  }
});

// Lets a name that hit the wrong-code limit accept its return code again.
onaizahRouter.post('/admin/players/:id/unlock', requireAdmin, async (req, res, next) => {
  try {
    const { count } = await prisma.onaizahPlayer.updateMany({ where: { id: String(req.params.id), gameId: GAME_ID }, data: { resumeFails: 0 } });
    if (!count) return err(res, 404, 'NOT_FOUND', 'No such player.');
    res.json({ unlocked: true });
  } catch (e) {
    next(e);
  }
});

onaizahRouter.delete('/admin/players/:id', requireAdmin, async (req, res, next) => {
  try {
    const { count } = await prisma.onaizahPlayer.deleteMany({ where: { id: String(req.params.id), gameId: GAME_ID } });
    if (!count) return err(res, 404, 'NOT_FOUND', 'No such player.');
    res.json({ removed: true });
  } catch (e) {
    next(e);
  }
});
