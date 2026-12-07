-- 关注评分快照（Batch 2 落地写入，此处冻结形状）：四维分 + coverage + 证据计数。
-- 缺失维度的分存 NULL（未知不按 0 处理），由读取层按有效维度加权。
CREATE TABLE game_watch_scores (
  id bigserial PRIMARY KEY,
  game_id bigint NOT NULL REFERENCES game_entities(id),
  computed_at timestamptz NOT NULL DEFAULT now(),
  market_score real,
  research_score real,
  news_score real,
  developer_value_score real,
  watch_score real,
  coverage real NOT NULL DEFAULT 0,
  evidence_count integer NOT NULL DEFAULT 0,
  confidence real NOT NULL DEFAULT 0,
  algorithm_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
