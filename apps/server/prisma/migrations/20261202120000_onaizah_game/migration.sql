-- CreateTable
CREATE TABLE "OnaizahPlayer" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "r1Score" INTEGER NOT NULL DEFAULT 0,
    "r2Score" INTEGER NOT NULL DEFAULT 0,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OnaizahPlayer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnaizahGuess" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "questionIndex" INTEGER NOT NULL,
    "participantId" TEXT NOT NULL,
    "selected" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL,
    "points" INTEGER NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OnaizahGuess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OnaizahPlayer_tokenHash_key" ON "OnaizahPlayer"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "OnaizahPlayer_gameId_nameKey_key" ON "OnaizahPlayer"("gameId", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "OnaizahGuess_playerId_round_questionIndex_participantId_key" ON "OnaizahGuess"("playerId", "round", "questionIndex", "participantId");

-- AddForeignKey
ALTER TABLE "OnaizahGuess" ADD CONSTRAINT "OnaizahGuess_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "OnaizahPlayer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

