-- 排名变化：与上一条成功快照对比的结果（数据独立于文章流，见设计文档）。
-- previous_rank 为 NULL 表示新上榜（change_type = 'new'）；algorithm_version 记录计算版本，
-- 算法演进时可重算、可解释历史。
CREATE TABLE ranking_changes (
  id bigserial PRIMARY KEY,
  game_id bigint NOT NULL REFERENCES platform_games(id),
  board_id bigint NOT NULL REFERENCES ranking_boards(id),
  capture_date date NOT NULL,
  previous_rank integer,
  current_rank integer,
  change_type text NOT NULL CHECK (change_type IN ('new', 'up', 'down', 'out')),
  change_amount integer NOT NULL,
  streak_days integer,
  comparison_snapshot_id bigint NOT NULL REFERENCES ranking_snapshots(id),
  algorithm_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (board_id, game_id, capture_date, algorithm_version)
);
