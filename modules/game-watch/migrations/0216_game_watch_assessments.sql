-- AI 游戏画像与研究结果（Batch 3 落地写入，冻结形状）：按证据指纹幂等——
-- 相同证据不重复付费分析；profile 含玩法/机制/循环等结构化结论，evidence 带原文引用。
CREATE TABLE game_watch_assessments (
  id bigserial PRIMARY KEY,
  game_id bigint NOT NULL REFERENCES game_entities(id),
  evidence_fingerprint text NOT NULL,
  profile jsonb,
  research_score real,
  developer_value_score real,
  reasons jsonb,
  evidence jsonb,
  confidence real,
  model text,
  prompt_version text NOT NULL DEFAULT '1',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (game_id, evidence_fingerprint, prompt_version)
);
