import { chromium } from "playwright-core"
import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import { resolve, extname } from "node:path"
import assert from "node:assert/strict"
const server = createServer(async (req, res) => {
  try {
    let p = req.url.split("?")[0]
    if (p.endsWith("/")) p += "index.html"
    res.setHeader("Content-Type", { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" }[extname(p)] || "application/octet-stream")
    res.end(await readFile(resolve("dist", "." + p)))
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((r) => server.listen(0, "127.0.0.1", r))
const browser = await chromium.launch({ channel: "chrome", headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  let signedIn = false,
    blocked = false,
    offline = false,
    calls = 0,
    apiCalls = 0
  const errors = []
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text())
  })
  page.on("pageerror", (e) => errors.push(e.message))
  await page.route("**/api/**", async (r) => {
    apiCalls++
    const name = new URL(r.request().url()).pathname.split("/").pop()
    if (name === "session")
      return r.fulfill({
        status: offline ? 503 : 200,
        json: offline ? { error: "offline" } : { configured: true, user: signedIn ? { email: "test@example.com", role: "owner" } : null },
      })
    if (name === "auth") {
      signedIn = r.request().postDataJSON().action !== "logout"
      return r.fulfill({ json: {} })
    }
    if (name === "config")
      return r.fulfill({
        json: {
          models: [
            { id: "openai/gpt-oss-120b", name: "GPT OSS", kind: "generation" },
            { id: "google/gemini-decision-1", name: "Gemini Decision", kind: "decision" },
          ],
        },
      })
    if (name === "generate") {
      calls++
      if (blocked)
        return r.fulfill({ status: 402, json: { error: "This request would exceed the shared demo spending limit. The owner can raise it in Admin." } })
      return r.fulfill({
        contentType: "text/event-stream",
        body:
          "data: " + JSON.stringify({ choices: [{ delta: { content: " The astronaut followed a distant signal. ".repeat(75) } }] }) + "\n\ndata: [DONE]\n\n",
      })
    }
    return r.fulfill({ json: { answers: {} } })
  })
  const root = `http://127.0.0.1:${server.address().port}/`
  const flight = root + "flight/"
  await page.goto(root)
  assert(await page.locator("#intro-title").isVisible())
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `Splash overflows at ${width}px`)
    await page.screenshot({ path: `logs/splash-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  assert.equal(apiCalls, 0)
  await page.getByRole("link", { name: "Start with the decision lab", exact: true }).click()
  await page.locator("#show-example").click()
  await page.locator("#worked-example").waitFor()
  assert.match(await page.locator("#worked-value").innerText(), /3 out of 3/)
  assert.equal(calls, 0)
  await page.getByRole("link", { name: "home", exact: true }).click()
  await page.getByRole("link", { name: "Try the recorded demo", exact: true }).click()
  await page.waitForFunction(() => document.querySelector("#flight-state").textContent.includes("Recorded demo"))
  assert.equal(calls, 0)
  assert.equal(await page.evaluate(() => localStorage.getItem("spaceship.mode")), "sim")
  await page.locator("#pointer").hover()
  await page.mouse.down()
  await page.mouse.move(900, 500, { steps: 8 })
  await page.mouse.up()
  await page.waitForFunction(() => document.querySelector("#text").textContent.length > 0)
  const simulatedText = await page.locator("#text").innerText()
  assert.match(simulatedText, /^(The alarm went off, but|They told us never to open the door to|From the moment the letter arrived,) /)
  assert(!simulatedText.includes("Lorem"))
  await page.locator("#flight-help").click()
  await page.locator("#flight-guide").waitFor()
  assert(await page.locator("#flight-guide").evaluate((dialog) => dialog.matches(":modal")))
  await page.screenshot({ path: "logs/flight-guide.png" })
  await page.getByRole("button", { name: "Back to the flight deck", exact: true }).click()
  assert(!(await page.locator("#flight-guide").isVisible()))
  assert((await page.locator("#text").innerText()).startsWith(simulatedText))
  await page.locator("#flight-help").click()
  await page.keyboard.press("Escape")
  assert(!(await page.locator("#flight-guide").isVisible()))
  assert((await page.locator("#text").innerText()).startsWith(simulatedText))
  assert(await page.locator("#flight-help").evaluate((button) => button === document.activeElement))
  await page.locator("#flight-action").click()
  await page.locator("[name=email]").fill("test@example.com")
  await page.locator("[value=verify]").click()
  await page.waitForFunction(() => document.querySelector("#flight-state").textContent.includes("Live generation"))
  await page.waitForTimeout(400)
  await page.locator("#pointer").hover()
  await page.mouse.down()
  await page.mouse.move(900, 500, { steps: 8 })
  await page.mouse.up()
  await page.waitForFunction(() => document.querySelector("#text").textContent.includes("astronaut"))
  assert(calls > 0)
  assert(!page.url().includes("live=true"))
  await page.screenshot({ path: "logs/flight-live.png" })
  await page.evaluate(() => localStorage.setItem("spaceship.generation", "openai/gpt-oss-120b"))
  await page.goto("about:blank")
  const beforeSplash = apiCalls
  await page.goto(root)
  assert(await page.locator("#intro-title").isVisible())
  assert.equal(apiCalls, beforeSplash)
  assert.equal(await page.evaluate(() => localStorage.getItem("spaceship.generation")), "openai/gpt-oss-120b")
  await page.getByRole("link", { name: "Start with the decision lab", exact: true }).click()
  await page.getByRole("link", { name: "flight deck", exact: true }).click()
  await page.waitForTimeout(400)
  await page.locator("#pointer").hover()
  await page.mouse.down()
  await page.mouse.move(900, 500, { steps: 8 })
  await page.mouse.up()
  await page.waitForFunction(() => document.querySelector("#text").textContent.includes("astronaut"))
  await page.locator("#flight-action").click()
  await page.locator("[value=sim]").click()
  await page.waitForFunction(() => document.querySelector("#flight-state").textContent.includes("recorded demo selected"))
  let before = calls
  await page.reload()
  await page.waitForTimeout(500)
  assert.equal(calls, before)
  await page.locator("#flight-action").click()
  await page.locator("[data-models]").waitFor()
  await page.locator("[value=live]").click()
  await page.waitForTimeout(400)
  await page.locator("#pointer").hover()
  await page.mouse.down()
  await page.mouse.move(900, 500, { steps: 8 })
  await page.mouse.up()
  await page.waitForFunction(() => document.querySelector("#text").textContent.includes("astronaut"))
  await page.goto("about:blank")
  blocked = true
  before = calls
  await page.goto(flight)
  await page.locator("#model-error").waitFor()
  assert.match(await page.locator("#model-error").innerText(), /shared demo spending limit/)
  await page.waitForTimeout(1800)
  assert.equal(calls, before + 1)
  assert(await page.locator("#flight-admin").isVisible())
  assert(!/lorem|ipsum/i.test(await page.locator("#text").innerText()))
  await page.screenshot({ path: "logs/flight-blocked.png" })
  blocked = false
  await page.locator("#flight-retry").click()
  await page.waitForTimeout(400)
  await page.locator("#pointer").hover()
  await page.mouse.down()
  await page.mouse.move(900, 500, { steps: 8 })
  await page.mouse.up()
  await page.waitForFunction(() => document.querySelector("#text").textContent.includes("astronaut"))
  await page.locator("#flight-action").click()
  await page.locator("[value=logout]").click()
  await page.waitForFunction(() => document.querySelector("#flight-state").textContent.includes("Recorded demo"))
  before = calls
  await page.waitForTimeout(500)
  assert.equal(calls, before)
  offline = true
  await page.reload()
  await page.waitForFunction(() => document.querySelector("#flight-state").textContent.includes("Could not check"))
  assert.equal(calls, before)
  assert.equal(await page.locator("#text").innerText(), "")
  await page.locator("#flight-action").click()
  await page.locator("[value=sim]").click()
  await page.waitForFunction(() => document.querySelector("#flight-state").textContent.includes("Recorded demo"))
  assert.deepEqual(errors, [])
  console.log(
    "PASS: splash without API calls, desktop/mobile layout, lab example and recorded demo navigation, native flight guide without text loss, signed-in return to splash, sign-in auto-live, streaming, lab return, explicit recorded demo preference, allowance stop/no retries, recovery, logout, access failure. All APIs mocked; no paid calls.",
  )
} finally {
  await browser.close()
  server.close()
}
