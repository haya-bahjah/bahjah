-- Which Bahjah build opened the room, and which one played the game.
--
-- NOT NULL with a constant default, which Postgres 11 and later add as a
-- catalogue-only change: no table rewrite, no backfill pass, and no lock a
-- running game would notice. The default is honest rather than a placeholder
-- -- every room and every game that exists today came from the website.
--
-- No index, deliberately. The dashboard groups the whole table by this
-- column with no date filter, which Postgres answers with a sequential scan
-- whatever indexes exist, and six distinct values would not change that.
-- gameType, which the neighbouring byType figure groups the same way, has
-- none either.
ALTER TABLE "Room" ADD COLUMN     "client" TEXT NOT NULL DEFAULT 'web';
ALTER TABLE "GameHistoryEntry" ADD COLUMN     "client" TEXT NOT NULL DEFAULT 'web';
