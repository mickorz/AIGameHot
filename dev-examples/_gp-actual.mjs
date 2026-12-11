const GAMEPIX_URL = "https://www.gamepix.com/trending";
const task = await taskSpace("aigamehot rankings capture: gamepix");
const page = task.page("p1");
try { await page.goto(GAMEPIX_URL, { timeout: 45000 }); } catch (e) {}
await page.waitForLoadState();
try { await page.waitForSelector("a[href*=\"/play/\"]", { timeout: 20000 }); } catch {}
await page.waitForTimeout(3000);
const games = await page.evaluate(() => {
  const seen = new Set();
  const out = [];
  for (const a of document.querySelectorAll("a[href*=\"/play/\"]")) {
    const slug = (a.getAttribute("href") || "").split("/play/")[1]?.replace(//$/, "");
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    const img = a.querySelector("img");
    const name = (img?.getAttribute("alt") || a.textContent || "").trim().slice(0, 120);
    if (!name) continue;
    out.push({ slug, name, cover: img?.getAttribute("src")?.split("?")[0] });
  }
  return out;
});
await task.finish({ keep: [] });
console.log(JSON.stringify(games));