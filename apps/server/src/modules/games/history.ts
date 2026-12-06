import type { GameType } from '@bahjah/shared';
import { prisma } from '../../db/prisma';
import { toPrismaGameType } from '../rooms/mappers';
import { getGameEngine, type GameEngineContext } from './engine';
import { recordEventGame } from '../events/leaderboard';

// Called right when an engine resolves a game to phase 'finished' (see the
// call sites in rooms/socket.ts and games/scheduler.ts) -- never for a room
// a host manually ends mid-game. A persistence hiccup here shouldn't break
// the live game for players already looking at the finished screen, so
// failures are swallowed after logging.
export async function persistGameHistory(
  code: string,
  gameType: GameType,
  ctx: GameEngineContext,
  data: unknown
): Promise<void> {
  const engine = getGameEngine(gameType);
  if (engine.onFinished) {
    try {
      await engine.onFinished(code, ctx, data);
    } catch (err) {
      console.error(`Failed to save finished-game data for room ${code}:`, err);
    }
  }
  if (!engine.getFinalResults) return;
  try {
    const host = ctx.members.find((m) => m.isHost);
    if (!host) return;
    const nameOf = (userId: string) => ctx.members.find((m) => m.userId === userId)?.displayName ?? userId;
    const results = engine.getFinalResults(data).map((r) => ({ ...r, displayName: nameOf(r.userId) }));
    // A private event's leaderboard keeps its own full record of the game.
    try {
      await recordEventGame(code, gameType, results);
    } catch (err) {
      console.error(`Failed to record event results for room ${code}:`, err);
    }
    // A broken highlights function must not cost the room its history row.
    let highlights: Record<string, Record<string, number>> | undefined;
    try {
      highlights = engine.getHighlights?.(data);
    } catch (err) {
      console.error(`Failed to compute game highlights for room ${code}:`, err);
    }
    await prisma.gameHistoryEntry.create({
      data: {
        roomCode: code,
        gameType: toPrismaGameType(gameType),
        hostId: host.userId,
        results,
        ...(highlights ? { highlights } : {}),
      },
    });
  } catch (err) {
    console.error(`Failed to persist game history for room ${code}:`, err);
  }
}
