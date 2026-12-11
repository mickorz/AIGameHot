const GAMEPIX_URL = "https://www.gamepix.com/trending";
const task = await taskSpace("aigamehot rankings capture: gamepix");
const page = task.page("p1");
try { await page.goto(GAMEPIX_URL, { timeout: 45000 }); } catch (e) {}
await page.waitForLoadState();
try { await page.waitForSelector("a[href*=\"/play/\"]", { timeout: 20000 }); } catch {}
await page.waitForTimeout(3000);
console.log('ok-reached-full');
