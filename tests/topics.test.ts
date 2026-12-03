// Topic pages: which articles a topic takes, and their counts.
// Written before the code, from the ways it can go wrong:
// - a company topic takes an article about another company that only mentions it (several subjects,
//   its name nowhere in the title), or drops one about it whose title names it in English, in another
//   case, next to Chinese text, or only by a product (it is the article's only subject);
// - a Latin name matches inside another word ("Community" is not Unity); a headline naming a company
//   that is not a subject of the article gets in;
// - a technical-direction topic stops taking its tags;
// - withdrawn or not yet released articles appear in a list or a count;
// - an article or story page names a topic its reports do not belong to;
// - an article page cannot tell which of its tags are a topic's own, so they link to filtered lists;
// - a topic without content has no page, or an unknown slug or a page past the end has one.
import { fact, mediaSource as MEDIA, officialSource as OFFICIAL, report, story, topicTag as T } from "./topic-fixtures.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { stopBoss } from "@aihot/backend/jobs/queue";
import { TOPICS, loadTopicPage, listTopicSummaries, topicsOfStory } from "@aihot/backend/publication/topics";
import { buildApp } from "../apps/api/src/app.ts";

const app = await buildApp();

before(async () => {
  await sql`INSERT INTO sources (id, name, kind, tier, participation_mode, next_fetch_at) VALUES
    (${OFFICIAL}, 'Official', 'rss', 'T1', 'editorial', '2100-01-01'),
    (${MEDIA}, 'Media', 'rss', 'T2', 'editorial', '2100-01-01')`;
});
after(async () => {
  await app.close();
  await stopBoss();
  await closeDb();
});

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);
const ids = (items: Array<{ id: string }>) => items.map((i) => i.id);
const page = async (slug: string, p = 1) => {
  const data = await loadTopicPage(slug, p, new Date());
  assert.ok(data, `${slug} page ${p}`);
  return data;
};
/** Every article of a topic, over all its pages. */
async function members(slug: string): Promise<string[]> {
  const first = await page(slug);
  const out = ids(first.items);
  for (let p = 2; p <= first.pageCount; p++) out.push(...ids((await page(slug, p)).items));
  return out;
}

test("a company topic takes the articles about it, not the ones that only mention it", async () => {
  const about = await report({ at: hoursAgo(30), title: `CrazyGames 开新活动页 ${T}`, subjects: ["crazygames"] });
  const product = await report({ at: hoursAgo(31), title: `Shell Shockers 新版上线 ${T}`, subjects: ["crazygames"] });
  const english = await report({ at: hoursAgo(32), title: `新游上线公告 ${T}`, originalTitle: `CrazyGames launches a game ${T}`, subjects: ["crazygames", "poki"] });
  const subpoena = await report({ at: hoursAgo(33), title: `加州检察长向 Poki 发出传票 ${T}`, subjects: ["poki", "crazygames", "itch-io"] });
  const lowerCase = await report({ at: hoursAgo(34), title: `poki 公布新的分成政策 ${T}`, subjects: ["poki", "crazygames"] });
  const pact = await report({ at: hoursAgo(35), title: `二十余家游戏公司签署安全协议 ${T}`, subjects: ["poki", "crazygames", "godot"] });
  const metadata = await report({ at: hoursAgo(36), title: `Community 标准发布，Poki 参与 ${T}`, subjects: ["unity", "poki"] });
  const adjacent = await report({ at: hoursAgo(37), title: `发布Unity的新游戏 ${T}`, subjects: ["unity", "poki"] });
  const headline = await report({ at: hoursAgo(38), title: `CrazyGames 被一篇盘点提到 ${T}`, subjects: ["godot"] });
  const aiTag = await report({ at: hoursAgo(39), title: `AI 关卡生成工具发布 ${T}`, tags: ["AI+游戏"] });

  const crazygames = await members("crazygames");
  for (const id of [about, product, english]) assert.ok(crazygames.includes(id), "about CrazyGames");
  for (const id of [subpoena, lowerCase, pact, headline]) assert.ok(!crazygames.includes(id), "only mentions CrazyGames");
  const poki = await members("poki");
  for (const id of [subpoena, lowerCase, metadata]) assert.ok(poki.includes(id), "about Poki");
  for (const id of [english, pact]) assert.ok(!poki.includes(id), "only mentions Poki");
  const unity = await members("unity");
  assert.ok(unity.includes(adjacent), "Unity next to Chinese text");
  assert.ok(!unity.includes(metadata), "Community is not Unity");
  assert.ok((await members("ai-plus-games")).includes(aiTag), "a technical direction takes its tag");

  // The article page names the topics it belongs to.
  const topicsOf = async (id: string) => {
    const res = await app.inject({ method: "GET", url: `/api/site/items/${id}` });
    return (JSON.parse(res.body) as { topics: Array<{ slug: string }> }).topics.map((t) => t.slug);
  };
  assert.deepEqual(await topicsOf(about), ["crazygames", "new-games"]);
  assert.deepEqual(await topicsOf(subpoena), ["poki", "new-games"]);
  assert.deepEqual(await topicsOf(pact), ["new-games"]);
  assert.deepEqual(await topicsOf(aiTag), ["ai-plus-games", "new-games"]);
});

test("an article page says which of its tags are a topic's own", async () => {
  // A direction's or a form's tags, and the tag cards show for a company (its subject tag is never shown).
  const id = await report({ at: hoursAgo(3), title: `CrazyGames 开源关卡编辑器 ${T}`, subjects: ["crazygames", "poki"], tags: ["AI+游戏", "开发工具", "CrazyGames", "Poki", "编辑器"] });
  const res = await app.inject({ method: "GET", url: `/api/site/items/${id}` });
  const body = JSON.parse(res.body) as { tags: string[]; tagTopics: Record<string, string>; topics: Array<{ slug: string }> };
  assert.deepEqual(body.tags, ["新游上线", "AI+游戏", "开发工具", "CrazyGames", "Poki", "编辑器"]);
  assert.deepEqual(body.tagTopics, { "新游上线": "new-games", "AI+游戏": "ai-plus-games", "开发工具": "engine-updates", CrazyGames: "crazygames", Poki: "poki" });
  // The company its title does not name is a topic of the tag, not of the article.
  assert.deepEqual(body.topics.map((t) => t.slug), ["crazygames", "ai-plus-games", "new-games", "engine-updates"]);
});

test("renaming a company topic keeps its old full name usable for search", async () => {
  const id = await report({at: hoursAgo(2), title: `CrazyGames 上架新游戏 ${T}`, subjects: ['crazygames'], selected: false});
  for (const query of ['CrazyGames', 'Crazy Games']) {
    const res = await app.inject({method: 'GET', url: `/api/site/pool?q=${encodeURIComponent(query)}`});
    assert.equal(res.statusCode, 200);
    assert.ok(ids(JSON.parse(res.body).items).includes(id), 'full company names must still find subject-tagged reports');
  }
});

test("a story page names the topics of its reports", async () => {
  const launch = await story(`AI 关卡工具 V2 发布 ${T}`);
  await report({ source: OFFICIAL, at: hoursAgo(26), title: `AI 关卡工具 V2 发布 ${T}`, tags: ["AI+游戏"], fact: await fact(launch.id, "发布 V2") });
  assert.deepEqual(await topicsOfStory(launch.id), [{ slug: "ai-plus-games", name: "AI 与游戏" }, { slug: "new-games", name: "新游上线" }]);
});

test("withdrawn articles stay out of lists and counts", async () => {
  const kept = await report({ at: hoursAgo(5), title: `itch.io 上线新游戏 ${T}`, subjects: ["itch-io"] });
  const withdrawn = await report({ at: hoursAgo(4), title: `itch.io 撤回的消息 ${T}`, subjects: ["itch-io"] });
  await sql`UPDATE publications SET visibility = 'withdrawn' WHERE article_id = ${withdrawn}`;

  const data = await page("itch-io");
  assert.deepEqual(ids(data.items), [kept]);
  assert.equal(data.topic.total, 1);
  const summary = (await listTopicSummaries()).topics.find((t) => t.slug === "itch-io")!;
  assert.equal(summary.latest?.title, `itch.io 上线新游戏 ${T}`, "the index shows the newest public article");
});

test("every topic has a page; unknown topics and pages past the end have none", async () => {
  const empty = await page("gdevelop");
  assert.equal(empty.topic.indexable, false, "a topic without content is not indexed");
  assert.deepEqual(empty.items, []);
  assert.equal(await loadTopicPage("not-a-topic", 1, new Date()), null);
  assert.equal(await loadTopicPage("gdevelop", 2, new Date()), null);
  const index = await app.inject({ method: "GET", url: "/api/site/topics" });
  const body = JSON.parse(index.body) as { groups: Array<{ key: string }>; topics: Array<{ slug: string }> };
  assert.deepEqual(body.groups.map((g) => g.key), ["company", "field", "genre"]);
  assert.deepEqual(body.topics.map((t) => t.slug).sort(), TOPICS.map((t) => t.slug).sort(), "the index lists every topic");
});
