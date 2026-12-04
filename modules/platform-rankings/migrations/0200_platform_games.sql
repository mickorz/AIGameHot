-- 游戏实体：platform + external_id（平台内的稳定标识，如 slug）识别同一款游戏；
-- 名称是最初观察到的写法，可能随平台改名更新。跨平台同款游戏的关联放到后续阶段。
CREATE TABLE platform_games (
  id bigserial PRIMARY KEY,
  platform text NOT NULL,
  external_id text NOT NULL,
  name text NOT NULL,
  url text,
  cover_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform, external_id)
);
