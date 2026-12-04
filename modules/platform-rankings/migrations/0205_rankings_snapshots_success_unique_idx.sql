CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS ranking_snapshots_board_day_success_idx
  ON ranking_snapshots (board_id, capture_date) WHERE status = 'success';
