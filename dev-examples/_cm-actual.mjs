const COOLMATH_HOME = "https://www.coolmathgames.com";
const task = await taskSpace("aigamehot rankings capture: coolmath");
const page = task.page("p1");
try { await page.goto(COOLMATH_HOME, { timeout: 45000 }); } catch (e) {}
await page.waitForLoadState();
await page.waitForTimeout(6000);
const boards = await page.evaluate(() => {
  const read = (title) => {
    const h = [...document.querySelectorAll("h2,h3")].find(x => x.textContent?.trim() === title);
    if (!h) return [];
    const section = h.closest("section,div");
    const seen = new Set();
    const out = [];
    for (const a of section.querySelectorAll("a[href]")) {
      const path = a.pathname || "";
      const seg = path.split("/")[1] || "";
      const head = seg.split("-")[0];
      const isNumericId = head.length > 0 && [...head].every(ch => ch >= "0" && ch <= "9");
      const slug = isNumericId && seg.includes("-") ? seg : null;
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      const img = a.querySelector("img");
      const name = (img?.getAttribute("alt") || a.textContent || "").trim().replace(/^Image loaded successfully: /, "").slice(0, 120);
      if (!name) continue;
      out.push({ slug, name, cover: img?.getAttribute("src") });
    }
    return out;
  };
  return { new: read("New This Week"), featured: read("Featured") };
});
await task.finish({ keep: [] });
console.log(JSON.stringify(boards));