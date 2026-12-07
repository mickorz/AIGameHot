-- 游戏与新闻事实的关联（证据层）。以 facts 为中心不对原始文章提取；
-- verified 由确定性规则判定（证据是否命中 fact 的三元组原文等），不由模型自评。
-- 同一事实对同一游戏只一条（幂等）；story_id 冗余存 facts.story_id 便于按事件聚合。
CREATE TABLE game_watch_news_links (
  id bigserial PRIMARY KEY,
  game_id bigint NOT NULL REFERENCES game_entities(id),
  fact_id bigint NOT NULL REFERENCES facts(id),
  story_id bigint REFERENCES stories(id),
  event_type text NOT NULL,
  confidence real NOT NULL,
  verified boolean,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fact_id, game_id)
);
