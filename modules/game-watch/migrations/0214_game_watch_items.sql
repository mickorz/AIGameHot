-- 关注条目：候选池与生命周期状态。Batch 0/1 只用 candidate/watching 两档，
-- 完整状态机（featured/cooling/archived）与人工覆盖在 Batch 4 落地。
-- discovered_via：ranking / news / both。
CREATE TABLE game_watch_items (
  id bigserial PRIMARY KEY,
  game_id bigint NOT NULL REFERENCES game_entities(id),
  status text NOT NULL DEFAULT 'candidate' CHECK (status IN ('candidate', 'watching', 'featured', 'cooling', 'archived')),
  discovered_via text NOT NULL DEFAULT '',
  manual_override jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (game_id)
);
