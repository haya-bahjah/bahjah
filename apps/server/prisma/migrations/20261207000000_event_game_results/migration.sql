-- One row per player per finished game of a private event that keeps a
-- leaderboard (events/registry.ts, GameEvent.leaderboard).
CREATE TABLE "EventGameResult" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "gameType" "GameType" NOT NULL,
    "roomCode" TEXT NOT NULL,
    "playedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "rank" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "isWinner" BOOLEAN NOT NULL,
    "playerCount" INTEGER NOT NULL,

    CONSTRAINT "EventGameResult_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EventGameResult_eventId_playedAt_idx" ON "EventGameResult"("eventId", "playedAt");
CREATE INDEX "EventGameResult_gameId_idx" ON "EventGameResult"("gameId");
