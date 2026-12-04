-- 排名明细：一次成功快照里每个游戏的原始位置与指标。rank 在快照内唯一。
CREATE TABLE ranking_entries (
  snapshot_id bigint NOT NULL REFERENCES ranking_snapshots(id) ON DELETE CASCADE,
  game_id bigint NOT NULL REFERENCES platform_games(id),
  rank integer NOT NULL,
  metrics jsonb,
  PRIMARY KEY (snapshot_id, game_id)
);
