// 探测三个 JS 渲染平台榜单页的 DOM 结构（ego-browser 渲染后提取）
const task = await taskSpace("h5 平台榜单结构探测");
const page = task.page("p1");

const targets = [
  { name: "poki-popular", url: "https://poki.com/en/popular", wait: 4000 },
  { name: "crazygames", url: "https://www.crazygames.com/", wait: 4000 },
  { name: "bilibili-btoy", url: "https://www.bilibili.com/btoy/square/", wait: 5000 },
];

const results = [];
for (const t of targets) {
  try {
    await page.goto(t.url, { timeout: 45000 });
    await page.waitForLoadState();
    await page.waitForTimeout(t.wait);
    const info = await page.evaluate(() => {
      const links = [...document.querySelectorAll("a[href]")];
      const gameLinks = links.filter(a => {
        const h = a.getAttribute("href") ?? "";
        // 各平台的游戏页形态：poki /<slug>（单段）、crazygames /game/<slug>、btoy /btoy/game 或带 gameId 参数
        return /\/(game|g)\//.test(h) || (/^\/[a-z0-9][a-z0-9-]{2,50}\/?$/.test(h) && (a.querySelector("img") !== null));
      });
      const seen = new Map();
      for (const a of gameLinks) {
        const href = a.getAttribute("href");
        if (seen.has(href)) continue;
        const name = (a.getAttribute("title") || a.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60);
        if (!name) continue;
        seen.set(href, name);
      }
      return {
        总链接数: links.length,
        候选游戏数: seen.size,
        前15: [...seen.entries()].slice(0, 15).map(([href, name]) => `${href} | ${name}`),
        页面标题: document.title.slice(0, 60),
      };
    });
    results.push({ target: t.name, ok: true, ...info });
  } catch (error) {
    results.push({ target: t.name, ok: false, error: String(error).slice(0, 150) });
  }
}
console.log(JSON.stringify(results, null, 1));
