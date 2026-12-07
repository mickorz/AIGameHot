-- 实体与平台游戏的映射。confidence 三档：1.0 platform（引发实体创建的平台身份）/
-- 0.8 alias（人工确认过的别名命中）/ 0.5 name（同名候选，不产生证据，待人工确认）。
-- match_method 同义记录来源；confirmed_by 记录人工操作者。每平台游戏至多一个实体。
CREATE TABLE game_entity_platforms (
  id bigserial PRIMARY KEY,
  game_id bigint NOT NULL REFERENCES game_entities(id),
  platform_game_id bigint NOT NULL REFERENCES platform_games(id),
  confidence real NOT NULL,
  match_method text NOT NULL,
  confirmed_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform_game_id)
);
