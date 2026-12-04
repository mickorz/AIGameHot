-- 榜单快照：不可变的历史记录。状态机约束——采集失败（failed）不写 entries、不参与变化计算，
-- 所以一次失败的抓取不会被误判成整榜跌出。同板同日只有一条 success（部分唯一索引），
-- 这是每日快照的幂等保护：重复触发同一天的采集会跳过而不是重复记录。
CREATE TABLE ranking_snapshots (
  id bigserial PRIMARY KEY,
  board_id bigint NOT NULL REFERENCES ranking_boards(id),
  capture_date date NOT NULL,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'success', 'partial', 'failed')),
  game_count integer,
  content_fingerprint text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
