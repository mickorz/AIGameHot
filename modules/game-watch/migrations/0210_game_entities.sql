-- 游戏统一实体：跨平台身份的锚点。canonical_name 是当前最优名称（展示用，不唯一——
-- 同名不同游戏靠 platforms 映射与人工消歧区分，不用名称做身份）。
CREATE TABLE game_entities (
  id bigserial PRIMARY KEY,
  canonical_name text NOT NULL,
  developer text,
  genres jsonb,
  status text NOT NULL DEFAULT 'active',
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
