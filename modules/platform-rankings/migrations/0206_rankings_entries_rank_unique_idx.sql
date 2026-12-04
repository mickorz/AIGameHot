CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS ranking_entries_snapshot_rank_idx
  ON ranking_entries (snapshot_id, rank);
