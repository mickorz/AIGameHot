-- 玩法趋势快照（Batch 3C）：按「品类 × 机制组合」聚合独立游戏的市场信号。
-- sample_game_ids 保存参与计算的游戏 id 集合（可解释、可复现）；同日同版本删除重写（幂等）。
CREATE TABLE genre_trend_snapshots (
  id bigserial PRIMARY KEY,
  genre_key text NOT NULL,
  mechanics_key text NOT NULL,
  game_count integer NOT NULL,
  market_valid_game_count integer NOT NULL,
  growing_game_count integer NOT NULL,
  platform_count integer NOT NULL,
  heat_7d real,
  heat_30d real,
  trend_status text NOT NULL CHECK (trend_status IN ('insufficient_data', 'trend_candidate', 'emerging', 'cross_platform')),
  sample_game_ids jsonb NOT NULL,
  algorithm_version integer NOT NULL DEFAULT 1,
  computed_at timestamptz NOT NULL DEFAULT now()
);
