-- 每日游戏推荐快照（Batch 4.2）：同日唯一（含 none 状态），重复执行幂等。
-- pick_type：featured（正式推荐：市场+研究+开发适配均有有效证据）/
--            research_candidate（值得研究但证据或覆盖不足）/ none（无合格候选）。
-- score_snapshot 保存推荐时的各项评分；selection_reasons 记录推荐依据（可追溯到真实证据）。
CREATE TABLE game_watch_daily_picks (
  id bigserial PRIMARY KEY,
  recommendation_date date NOT NULL,
  game_id bigint REFERENCES game_entities(id),
  pick_type text NOT NULL CHECK (pick_type IN ('featured', 'research_candidate', 'none')),
  selection_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  score_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  algorithm_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recommendation_date)
);
