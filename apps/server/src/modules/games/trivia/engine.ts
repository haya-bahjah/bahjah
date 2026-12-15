import { randomInt } from 'crypto';
import type { RoomMemberSummary } from '@bahjah/shared';
import { prisma } from '../../../db/prisma';
import { GameActionError, type GameEngine, type GameEngineContext, type GameEngineResult, hostPlays, tablePlayers } from '../engine';
import {
  clearTriviaRoomConfig,
  defaultTriviaConfig,
  getEventTriviaBank,
  getRecentQuestionIds,
  getTriviaRoomConfig,
  recordRecentQuestionIds,
  resolveTriviaPool,
  type TriviaRoomConfig,
} from './config';
import type { TriviaDifficulty, TriviaQuestion } from './questionBank';

const QUESTION_SECONDS = 15;

// The reveal screen carries the correct answer AND the new standings, which
// is the part a room actually reacts to out loud -- six seconds was not
// enough to read the answer, find yourself on the board and say anything
// about it before the next question arrived.
const REVEAL_SECONDS = 10;

// "Get Ready!" before the first question. Three seconds was over before a
// room had finished looking up at the screen; this gives everyone time to
// stop talking and put their thumbs on their phones.
const COUNTDOWN_SECONDS = 7;
const TOTAL_ROUNDS = 10;

const POINTS_CORRECT = 100;
const MAX_SPEED_BONUS = 50;
const STREAK_BONUS_PER_STEP = 10;
const MAX_STREAK_BONUS = 50;

interface TriviaPublicQuestion {
  id: string;
  category: string;
  categoryAr?: string;
  difficulty?: TriviaDifficulty;
  prompt: string;
  promptAr?: string;
  choices: string[];
  choicesAr?: string[];
}

interface RoundScore {
  correct: boolean;
  base: number;
  speedBonus: number;
  streakBonus: number;
  total: number;
  streak: number;
}

interface PendingAnswer {
  choiceIndex: number;
  answeredAt: number;
}

interface FinalStats {
  correctCount: number;
  speedPct: number;
}

interface TriviaData {
  // Full resolved questions (including correctIndex) for this room's
  // playthrough, decided once at createInitialState so every later phase
  // is self-contained -- no re-reading the global bank or room config by
  // id, which matters once custom (per-room) questions are in the mix.
  questions: TriviaQuestion[];
  totalRounds: number;
  roundIndex: number;
  currentQuestion?: TriviaPublicQuestion;
  correctIndex?: number;
  // userId -> answer, only present (and only sent to clients) during the
  // 'question' phase, cleared once the round resolves.
  pendingAnswers?: Record<string, PendingAnswer>;
  lastRoundScores?: Record<string, RoundScore>;
  scores: Record<string, number>;
  streaks: Record<string, number>;
  // Cumulative across the whole game, for the finished-phase personal stats
  // (doc: "Correct: 18/20", speed percentage). correctCounts/answeredRoundsCount
  // are keyed by userId; speedFractionSum sums the same 0..1 "how much time was
  // left when they answered" fraction already used for the speed bonus, over
  // every round they answered (correct or not) -- see resolveRound.
  correctCounts: Record<string, number>;
  answeredRoundsCount: Record<string, number>;
  speedFractionSum: Record<string, number>;
  // userId -> their longest run of correct answers this game, for the game
  // night recap. Optional so a game already running when it shipped loads.
  bestStreaks?: Record<string, number>;
  // Computed once, only present once phase === 'finished'.
  finalStats?: Record<string, FinalStats>;
  phaseEndsAt?: number;
  questionStartedAt?: number;
  winnerUserIds?: string[];
}

interface TriviaAnswerAction {
  type: 'answer';
  choiceIndex: number;
}

// What a client is actually allowed to see -- notably NEVER data.questions
// (the full 10-question set, correctIndex included, decided once up front
// for the whole game) or the raw pendingAnswers map (which choiceIndex each
// player picked while the round is still live, letting one player copy
// another's answer). Everything else mirrors TriviaData.
interface TriviaClientView {
  totalRounds: number;
  roundIndex: number;
  currentQuestion?: TriviaPublicQuestion;
  correctIndex?: number;
  answeredCount?: number;
  lastRoundScores?: Record<string, RoundScore>;
  scores: Record<string, number>;
  phaseEndsAt?: number;
  winnerUserIds?: string[];
  finalStats?: Record<string, FinalStats>;
}

function toPublicQuestion(question: TriviaQuestion): TriviaPublicQuestion {
  return {
    id: question.id,
    category: question.category,
    categoryAr: question.categoryAr,
    difficulty: question.difficulty,
    prompt: question.prompt,
    promptAr: question.promptAr,
    choices: question.choices,
    choicesAr: question.choicesAr,
  };
}

// Fisher-Yates with a CSPRNG. The previous `sort(() => Math.random() - 0.5)`
// is visibly biased -- questions near the front of the bank's load order
// kept surfacing near the front of every game.
function shuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Chooses the game's questions: always `count` of them (10) when the pool
// allows, whatever mix of difficulties the host picked.
//
// - Each difficulty in play (plus host-authored custom questions, which have
//   none) is a group, and the count is shared out as evenly as the groups
//   allow -- easy+hard gets 5/5, all three get 4/3/3 with the extra one
//   landing on a random group each game. A group too small for its share
//   hands the rest to the others.
// - Within a group, questions this host hasn't served recently come first,
//   so replays and new rooms don't repeat the last game's set until the
//   pool is actually exhausted.
// - The final order is shuffled, so difficulties are interleaved rather
//   than played in blocks.
export function pickQuestions(pool: TriviaQuestion[], count: number, recentIds: readonly string[] = []): TriviaQuestion[] {
  // Most recently served first in recentIds -- rank so the least recently
  // played of the seen questions are reused first when a group runs dry.
  const recentRank = new Map<string, number>();
  recentIds.forEach((id, i) => {
    if (!recentRank.has(id)) recentRank.set(id, i);
  });

  const groups = new Map<string, TriviaQuestion[]>();
  for (const q of pool) {
    const key = q.difficulty ?? 'custom';
    const list = groups.get(key) ?? [];
    list.push(q);
    groups.set(key, list);
  }
  // Each difficulty's questions, unseen ones first, and a note of how many
  // of them are unseen -- the share-out below needs that line.
  const groupings = [...groups.values()].map((list) => {
    const fresh = shuffle(list.filter((q) => !recentRank.has(q.id)));
    const seen = shuffle(list.filter((q) => recentRank.has(q.id))).sort(
      (a, b) => recentRank.get(b.id)! - recentRank.get(a.id)!
    );
    return { questions: [...fresh, ...seen], freshCount: fresh.length };
  });
  const ordered = groupings.map((g) => g.questions);

  const target = Math.min(count, pool.length);
  const quotas = ordered.map(() => 0);

  // Share the round out evenly between the difficulties, taking as many as
  // can be taken from each in turn.
  //
  // `ceiling` is what a group may give in this pass. Run twice: once where a
  // group may only give questions this host has not served before, and then,
  // if the round is still short, once where anything goes.
  //
  // The second pass is what was missing. With one ceiling -- the whole group
  // -- the even share-out kept asking a difficulty for its quota after that
  // difficulty had run out of unseen questions, so it handed back ones the
  // room had already played while another difficulty still had fresh ones
  // sitting there. Measured on a pool of 126 across three difficulties, one
  // of them small: repeats from the second game, eight of them over four
  // games, none of which the pool made necessary.
  //
  // An even spread of difficulty is worth having, but not at the price of
  // asking a room a question it answered twenty minutes ago.
  const shareOut = (ceiling: (i: number) => number) => {
    let remaining = target - quotas.reduce((sum, n) => sum + n, 0);
    while (remaining > 0) {
      const open = shuffle(ordered.map((_, i) => i).filter((i) => quotas[i] < ceiling(i)));
      if (open.length === 0) break;
      const minQuota = Math.min(...open.map((i) => quotas[i]));
      for (const i of open) {
        if (remaining === 0) break;
        if (quotas[i] !== minQuota) continue;
        quotas[i] += 1;
        remaining -= 1;
      }
    }
  };

  shareOut((i) => groupings[i].freshCount);
  shareOut((i) => ordered[i].length);

  return shuffle(ordered.flatMap((list, i) => list.slice(0, quotas[i])));
}

// An event bank split into whole games (EventGame.triviaBank.decks): the deck
// with the fewest questions this host has served lately, and of those the
// one played longest ago, in a fresh order. Null if no deck can fill a game
// from this pool, so the ordinary pick takes over.
export function pickEventDeck(pool: TriviaQuestion[], decks: string[][], recentIds: readonly string[]): TriviaQuestion[] | null {
  const byId = new Map(pool.map((q) => [q.id, q]));
  const recentRank = new Map<string, number>();
  recentIds.forEach((id, i) => { if (!recentRank.has(id)) recentRank.set(id, i); });
  const candidates = decks
    .map((ids) => ids.map((id) => byId.get(id)).filter((q): q is TriviaQuestion => Boolean(q)))
    .filter((qs) => qs.length >= Math.min(TOTAL_ROUNDS, pool.length) && qs.length > 0)
    .map((qs) => {
      const seen = qs.map((q) => recentRank.get(q.id)).filter((r): r is number => r !== undefined);
      // Lower rank = served more recently; a deck never served sorts first.
      return { qs, seen: seen.length, newest: seen.length ? Math.min(...seen) : Infinity };
    })
    .sort((a, b) => a.seen - b.seen || (a.newest === b.newest ? 0 : a.newest > b.newest ? -1 : 1));
  const best = candidates[0];
  return best ? shuffle(best.qs).slice(0, TOTAL_ROUNDS) : null;
}

// The same question with its four choices in a new order, Arabic kept in
// step with English, and correctIndex following the right answer.
export function shuffleChoices(question: TriviaQuestion): TriviaQuestion {
  const order = shuffle(question.choices.map((_, i) => i));
  return {
    ...question,
    choices: order.map((i) => question.choices[i]),
    choicesAr: question.choicesAr ? order.map((i) => question.choicesAr![i]) : undefined,
    correctIndex: order.indexOf(question.correctIndex),
  };
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

// Who is playing. In a TV room the host creates/monitors the game from the
// big screen and never plays; in a phones-only room they play along. Every
// scoring/threshold/seeding site filters through this, since ctx.members
// always includes the host (correct for the lobby roster).
function playableMembers(ctx: GameEngineContext): RoomMemberSummary[] {
  return tablePlayers(ctx);
}

function startRound(data: TriviaData, roundIndex: number): GameEngineResult<TriviaData> {
  if (roundIndex >= data.questions.length) {
    const topScore = Math.max(0, ...Object.values(data.scores));
    const winnerUserIds = Object.entries(data.scores)
      .filter(([, score]) => score === topScore && topScore > 0)
      .map(([userId]) => userId);
    const finalStats: Record<string, FinalStats> = Object.fromEntries(
      Object.keys(data.scores).map((userId) => {
        const answered = data.answeredRoundsCount[userId] ?? 0;
        const speedPct = answered > 0 ? Math.round((100 * (data.speedFractionSum[userId] ?? 0)) / answered) : 0;
        return [userId, { correctCount: data.correctCounts[userId] ?? 0, speedPct }];
      })
    );
    return {
      phase: 'finished',
      data: {
        ...data,
        roundIndex,
        currentQuestion: undefined,
        correctIndex: undefined,
        pendingAnswers: undefined,
        lastRoundScores: undefined,
        phaseEndsAt: undefined,
        questionStartedAt: undefined,
        winnerUserIds,
        finalStats,
      },
    };
  }

  const question = data.questions[roundIndex];
  const now = Date.now();
  const phaseEndsAt = now + QUESTION_SECONDS * 1000;
  return {
    phase: 'question',
    data: {
      ...data,
      roundIndex,
      currentQuestion: toPublicQuestion(question),
      correctIndex: undefined,
      pendingAnswers: {},
      lastRoundScores: undefined,
      phaseEndsAt,
      questionStartedAt: now,
    },
    nextTickAt: phaseEndsAt,
  };
}

function resolveRound(ctx: GameEngineContext, data: TriviaData): GameEngineResult<TriviaData> {
  const question = data.questions[data.roundIndex];
  const pendingAnswers = data.pendingAnswers ?? {};
  const scores = { ...data.scores };
  const streaks = { ...data.streaks };
  const correctCounts = { ...data.correctCounts };
  const answeredRoundsCount = { ...data.answeredRoundsCount };
  const speedFractionSum = { ...data.speedFractionSum };
  const bestStreaks = { ...(data.bestStreaks ?? {}) };
  const lastRoundScores: Record<string, RoundScore> = {};
  const questionMs = QUESTION_SECONDS * 1000;
  const phaseEndsAt = data.phaseEndsAt ?? Date.now();

  for (const member of playableMembers(ctx)) {
    const answer = pendingAnswers[member.userId];
    const isCorrect = Boolean(question && answer && answer.choiceIndex === question.correctIndex);

    if (answer) {
      const remainingFraction = clamp01((phaseEndsAt - answer.answeredAt) / questionMs);
      answeredRoundsCount[member.userId] = (answeredRoundsCount[member.userId] ?? 0) + 1;
      speedFractionSum[member.userId] = (speedFractionSum[member.userId] ?? 0) + remainingFraction;

      if (isCorrect) {
        const speedBonus = Math.round(MAX_SPEED_BONUS * remainingFraction);
        const nextStreak = (streaks[member.userId] ?? 0) + 1;
        streaks[member.userId] = nextStreak;
        bestStreaks[member.userId] = Math.max(bestStreaks[member.userId] ?? 0, nextStreak);
        const streakBonus = Math.min(MAX_STREAK_BONUS, STREAK_BONUS_PER_STEP * (nextStreak - 1));
        const total = POINTS_CORRECT + speedBonus + streakBonus;

        scores[member.userId] = (scores[member.userId] ?? 0) + total;
        correctCounts[member.userId] = (correctCounts[member.userId] ?? 0) + 1;
        lastRoundScores[member.userId] = { correct: true, base: POINTS_CORRECT, speedBonus, streakBonus, total, streak: nextStreak };
        continue;
      }
    }

    streaks[member.userId] = 0;
    lastRoundScores[member.userId] = { correct: false, base: 0, speedBonus: 0, streakBonus: 0, total: 0, streak: 0 };
  }

  const revealEndsAt = Date.now() + REVEAL_SECONDS * 1000;
  return {
    phase: 'reveal',
    data: {
      ...data,
      correctIndex: question?.correctIndex,
      pendingAnswers: undefined,
      lastRoundScores,
      scores,
      correctCounts,
      answeredRoundsCount,
      speedFractionSum,
      bestStreaks,
      streaks,
      phaseEndsAt: revealEndsAt,
      questionStartedAt: undefined,
    },
    nextTickAt: revealEndsAt,
  };
}

export const triviaEngine: GameEngine<TriviaData, TriviaAnswerAction> = {
  gameType: 'trivia',

  async loadConfig(code) {
    const stored = await getTriviaRoomConfig(code);
    const config: TriviaRoomConfig = stored ?? defaultTriviaConfig();
    const pool = await resolveTriviaPool(code, config);
    // The pick happens here rather than in createInitialState because it
    // needs the host's recently-served history, which lives in Redis.
    const room = await prisma.room.findUnique({ where: { code }, select: { hostId: true } });
    const hostId = room?.hostId ?? null;
    const recentIds = hostId ? await getRecentQuestionIds(hostId) : [];
    const eventBank = await getEventTriviaBank(code);
    const deck = eventBank?.decks ? pickEventDeck(pool, eventBank.decks, recentIds) : null;
    const picked = deck ?? pickQuestions(pool, TOTAL_ROUNDS, recentIds);
    // An event's own questions are written with the answer wherever the
    // author put it (mostly first), so their choices are reshuffled for every
    // game. The bank's are already varied and keep their order.
    const questions = eventBank ? picked.map(shuffleChoices) : picked;
    if (hostId) {
      await recordRecentQuestionIds(hostId, questions.map((q) => q.id));
    }
    return { config, pool, questions };
  },

  createInitialState(ctx) {
    const loaded = ctx.config as { config: TriviaRoomConfig; pool: TriviaQuestion[]; questions?: TriviaQuestion[] } | undefined;
    const questions = loaded?.questions ?? pickQuestions(loaded?.pool ?? [], TOTAL_ROUNDS);
    const players = playableMembers(ctx);
    const initial: TriviaData = {
      questions,
      totalRounds: questions.length,
      roundIndex: -1,
      scores: Object.fromEntries(players.map((m) => [m.userId, 0])),
      streaks: Object.fromEntries(players.map((m) => [m.userId, 0])),
      correctCounts: Object.fromEntries(players.map((m) => [m.userId, 0])),
      answeredRoundsCount: Object.fromEntries(players.map((m) => [m.userId, 0])),
      speedFractionSum: Object.fromEntries(players.map((m) => [m.userId, 0])),
    };
    const phaseEndsAt = Date.now() + COUNTDOWN_SECONDS * 1000;
    return { phase: 'countdown', data: { ...initial, phaseEndsAt }, nextTickAt: phaseEndsAt };
  },

  applyAction(ctx, phase, data, userId, action) {
    const member = ctx.members.find((m) => m.userId === userId);
    if (member?.isHost && !hostPlays(ctx)) {
      throw new GameActionError('HOST_CANNOT_PLAY', 'The host does not answer questions -- you are monitoring this round.');
    }
    if (phase !== 'question') {
      throw new GameActionError('INVALID_PHASE', 'No question is open for answers right now.');
    }
    if (!action || action.type !== 'answer') {
      throw new GameActionError('INVALID_ACTION', 'Unrecognized trivia action.');
    }
    const question = data.currentQuestion;
    const { choiceIndex } = action;
    if (!question || typeof choiceIndex !== 'number' || choiceIndex < 0 || choiceIndex >= question.choices.length) {
      throw new GameActionError('INVALID_ACTION', 'Invalid answer choice.');
    }
    const pendingAnswers = data.pendingAnswers ?? {};
    if (pendingAnswers[userId] !== undefined) {
      throw new GameActionError('ALREADY_ANSWERED', "You've already answered this question.");
    }

    const nextPending = { ...pendingAnswers, [userId]: { choiceIndex, answeredAt: Date.now() } };
    if (Object.keys(nextPending).length >= playableMembers(ctx).length) {
      return resolveRound(ctx, { ...data, pendingAnswers: nextPending });
    }

    return { phase, data: { ...data, pendingAnswers: nextPending }, nextTickAt: data.phaseEndsAt };
  },

  tick(ctx, phase, data) {
    if (phase === 'countdown') return startRound(data, 0);
    if (phase === 'question') return resolveRound(ctx, data);
    if (phase === 'reveal') return startRound(data, data.roundIndex + 1);
    return { phase, data };
  },

  async cleanup(code) {
    await clearTriviaRoomConfig(code);
  },

  toClientView(_ctx, _phase, data): TriviaClientView {
    return {
      totalRounds: data.totalRounds,
      roundIndex: data.roundIndex,
      currentQuestion: data.currentQuestion,
      correctIndex: data.correctIndex,
      answeredCount: data.pendingAnswers ? Object.keys(data.pendingAnswers).length : undefined,
      lastRoundScores: data.lastRoundScores,
      scores: data.scores,
      phaseEndsAt: data.phaseEndsAt,
      winnerUserIds: data.winnerUserIds,
      finalStats: data.finalStats,
    };
  },

  getFinalResults(data) {
    const winners = new Set(data.winnerUserIds ?? []);
    return Object.entries(data.scores).map(([userId, score]) => ({
      userId,
      score,
      isWinner: winners.has(userId),
    }));
  },

  // answerMs is the total time taken over every question answered, rebuilt
  // from the same "fraction of the clock left" the speed bonus is paid on.
  getHighlights(data) {
    const questionMs = QUESTION_SECONDS * 1000;
    return Object.fromEntries(
      Object.keys(data.scores).map((userId) => {
        const answered = data.answeredRoundsCount[userId] ?? 0;
        const answerMs = Math.round((answered - (data.speedFractionSum[userId] ?? 0)) * questionMs);
        return [
          userId,
          {
            rounds: data.totalRounds,
            answered,
            correct: data.correctCounts[userId] ?? 0,
            answerMs: Math.max(0, answerMs),
            bestStreak: data.bestStreaks?.[userId] ?? 0,
          },
        ];
      })
    );
  },
};
