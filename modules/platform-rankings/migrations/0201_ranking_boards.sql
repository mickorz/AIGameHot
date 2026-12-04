-- 榜单定义：平台 + 榜单类型唯一。adapter 是解析器名（adapters/），config 存解析配置
-- （标题锚点、选择器），后台可调而不改代码。capture_hour 是每日采集时刻（北京时间小时）。
CREATE TABLE ranking_boards (
  id bigserial PRIMARY KEY,
  platform text NOT NULL,
  board_key text NOT NULL,
  title text NOT NULL,
  adapter text NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  capture_hour smallint NOT NULL DEFAULT 7,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform, board_key)
);
