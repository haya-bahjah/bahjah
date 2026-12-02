import type { GameType } from '@bahjah/shared';
import { prisma } from '../../db/prisma';
import { toPrismaGameType } from '../rooms/mappers';
import { getRoomClient } from '../rooms/service';
import { getGameEngine, type GameEngineContext } from './engine';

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
    // A broken highlights function must not cost the room its history row.
    let highlights: Record<string, Record<string, number>> | undefined;
    try {
      highlights = engine.getHighlights?.(data);
    } catch (err) {
      console.error(`Failed to compute game highlights for room ${code}:`, err);
    }
    // Read now, while the room still exists, rather than joined on later:
    // roomCode is a reused short code and a Room row cascades away with its
    // host's account, so this is the only moment the attribution is certain.
    // One extra query, once per finished game.
    const client = await getRoomClient(code);
    await prisma.gameHistoryEntry.create({
      data: {
        roomCode: code,
        gameType: toPrismaGameType(gameType),
        hostId: host.userId,
        client,
        results,
        ...(highlights ? { highlights } : {}),
      },
    });
  } catch (err) {
    console.error(`Failed to persist game history for room ${code}:`, err);
  }
}
