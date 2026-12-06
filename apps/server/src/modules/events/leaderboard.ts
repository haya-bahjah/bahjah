import { randomUUID } from 'node:crypto';
import type { GameType } from '@bahjah/shared';
import { prisma } from '../../db/prisma';
import { fromPrismaGameType, toPrismaGameType } from '../rooms/mappers';
import { getEventById, type GameEvent } from './registry';

// A private event's leaderboard across its games (GameEvent.leaderboard).
//
// Every finished game of the event is recorded in full -- every player, their
// score on that game's own scale, their place -- for the report afterwards.
// The games score on very different scales (a Trivia winner has hundreds of
// points, an Auction winner tens), so the board ranks by place, not score:
// in every game 1st earns 3 points, 2nd 2 and 3rd 1, ties sharing a place.
// A player is their guest identity, which a phone keeps from one game to the
// next for the evening.

const PLACE_POINTS = [3, 2, 1];

export interface FinishedResult {
  userId: string;
  displayName: string;
  score: number;
  isWinner: boolean;
}

// Places with ties shared (1, 1, 3). A score of nothing earns no place points,
// so a game nobody scored in hands out none.
export function placeResults(results: FinishedResult[]) {
  const sorted = [...results].sort((a, b) => b.score - a.score);
  return sorted.map((r) => {
    const rank = sorted.findIndex((o) => o.score === r.score) + 1;
    const points = r.score > 0 ? PLACE_POINTS[rank - 1] ?? 0 : 0;
    return { ...r, rank, points };
  });
}

// Called when a game finishes (games/history.ts). Rooms of events without a
// leaderboard, and ordinary rooms, record nothing.
export async function recordEventGame(code: string, gameType: GameType, results: FinishedResult[]): Promise<void> {
  if (results.length === 0) return;
  const room = await prisma.room.findUnique({ where: { code }, select: { eventId: true } });
  const event = getEventById(room?.eventId);
  if (!event?.leaderboard) return;
  const gameId = randomUUID();
  const playedAt = new Date();
  await prisma.eventGameResult.createMany({
    data: placeResults(results).map((r) => ({
      eventId: event.id,
      gameId,
      gameType: toPrismaGameType(gameType),
      roomCode: code,
      playedAt,
      userId: r.userId,
      displayName: r.displayName,
      score: Math.round(r.score),
      rank: r.rank,
      points: r.points,
      isWinner: r.isWinner,
      playerCount: results.length,
    })),
  });
}

interface Standing {
  userId: string;
  name: string;
  points: number;
  wins: number;
  podiums: number;
  games: number;
  bestScore: number;
}

const byStanding = (a: Standing, b: Standing) =>
  b.points - a.points || b.wins - a.wins || b.podiums - a.podiums || b.bestScore - a.bestScore || a.name.localeCompare(b.name);

function tally(rows: { userId: string; displayName: string; points: number; rank: number; score: number; playedAt: Date }[]): Standing[] {
  const by = new Map<string, Standing & { lastAt: number }>();
  for (const r of rows) {
    const s = by.get(r.userId) ?? { userId: r.userId, name: r.displayName, points: 0, wins: 0, podiums: 0, games: 0, bestScore: 0, lastAt: 0 };
    s.points += r.points;
    s.games += 1;
    if (r.rank === 1 && r.points > 0) s.wins += 1;
    if (r.points > 0) s.podiums += 1;
    s.bestScore = Math.max(s.bestScore, r.score);
    // The name they last played under.
    if (r.playedAt.getTime() >= s.lastAt) { s.name = r.displayName; s.lastAt = r.playedAt.getTime(); }
    by.set(r.userId, s);
  }
  return [...by.values()].map(({ lastAt: _lastAt, ...s }) => s).sort(byStanding);
}

export async function getEventLeaderboard(event: GameEvent, includeAll: boolean) {
  const since = !includeAll && event.leaderboard?.since ? new Date(event.leaderboard.since) : null;
  const rows = await prisma.eventGameResult.findMany({
    where: { eventId: event.id, ...(since ? { playedAt: { gte: since } } : {}) },
    orderBy: { playedAt: 'asc' },
  });
  const games = event.games.map((g) => {
    const mine = rows.filter((r) => fromPrismaGameType(r.gameType) === g.gameType);
    return {
      gameType: g.gameType,
      gamesPlayed: new Set(mine.map((r) => r.gameId)).size,
      top: tally(mine).filter((s) => s.points > 0).slice(0, 3),
    };
  });
  return {
    since: since ? since.toISOString() : null,
    gamesPlayed: new Set(rows.map((r) => r.gameId)).size,
    players: new Set(rows.map((r) => r.userId)).size,
    updatedAt: rows.length ? rows[rows.length - 1].playedAt.toISOString() : null,
    combined: tally(rows).filter((s) => s.points > 0),
    games,
  };
}
