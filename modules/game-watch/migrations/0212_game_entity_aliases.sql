-- 实体别名：名称匹配的查找索引。alias 存归一化形式（小写、单空格），
-- source：seed（实体自身名称）/ manual（人工确认）/ news（AI 提取，待确认）。
CREATE TABLE game_entity_aliases (
  id bigserial PRIMARY KEY,
  game_id bigint NOT NULL REFERENCES game_entities(id),
  alias text NOT NULL,
  language text,
  source text NOT NULL DEFAULT 'seed',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (game_id, alias)
);
