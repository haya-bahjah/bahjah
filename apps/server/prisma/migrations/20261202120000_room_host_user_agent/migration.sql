-- Records the host's browser once, at room creation, to measure which TV
-- engines our hosts actually run. Nullable with no default, so Postgres adds
-- it as a catalogue-only change: no table rewrite, no backfill, and no lock
-- that a running game would notice. Existing rows stay NULL.
ALTER TABLE "Room" ADD COLUMN     "hostUserAgent" TEXT;
