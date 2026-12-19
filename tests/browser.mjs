// Run only against a newly created, disposable account.
import { chromium } from "playwright-core"
import assert from "node:assert/strict"
const url = process.env.TEST_URL || "http://localhost:3000"
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
})
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, locale: "ko-KR" })
  page.setDefaultTimeout(8000)
  const click = (label) => page.getByRole("button", { name: label, exact: true }).first().click()
  const fill = (name, value) => page.locator("[name=" + name + "]").fill(value)
  const select = (name, value) => page.selectOption("[name=" + name + "]", value)
  const save = async () => {
    await click("저장하기")
    await page.getByRole("dialog").waitFor({ state: "hidden" })
  }
  const data = async () => {
    const response = await page.request.get(url + "/api/export")
    assert.equal(response.status(), 200)
    return response.json()
  }
  assert.equal((await page.request.get(url + "/api/export")).status(), 401)
  await page.goto(url)
  await fill("username", process.env.TEST_USER)
  await fill("password", process.env.TEST_PASSWORD)
  await click("로그인")
  await page.getByText("남은 휴가").waitFor()
  assert.equal((await data()).entries.length, 0)
  await click("설정")
  await page.getByRole("button", { name: /전환 기준/ }).click()
  await fill("rate", "5")
  await save()
  await click("상벌심의")
  const slot = page.locator(".slot>button").first()
  await slot.click()
  await page.getByRole("dialog").waitFor()
  await page.keyboard.press("Escape")
  assert.equal((await data()).rounds.length, 0)
  await slot.click()
  await page.getByLabel("해당 사항 없음").check()
  await save()
  assert.equal((await data()).rounds[0].status, "none")
  await page.locator(".slot>button").nth(1).click()
  await fill("amount", "5")
  await fill("title", "테스트")
  await save()
  await click("홈")
  await page.locator(".recent .row").filter({ hasText: "테스트" }).click()
  await page.locator(".slot>button[aria-expanded=true]").waitFor()
  assert.equal(await page.locator(".detail .row").count(), 1)
  await click("홈")
  await click("포상휴가 전환")
  await click("전환하기")
  await page.getByRole("dialog").waitFor({ state: "hidden" })
  await click("휴가")
  await click("휴가 일정 등록")
  await select("type", "reward")
  await fill("startDate", "2026-12-20")
  await fill("endDate", "2026-12-22")
  assert.equal(await page.locator("[name=days]").inputValue(), "3")
  await fill("days", "1")
  await save()
  const row = page.locator("button.row").filter({ hasText: "포상휴가" }).first()
  await row.click()
  await select("status", "used")
  await save()
  await page.reload()
  const d = await data()
  assert.equal(d.entries.length, 3)
  assert.equal(
    d.entries.find((t) => t.type === "earn").reviewId,
    d.rounds.find((r) => r.status === "done").id,
  )
  assert.equal(d.entries.find((t) => t.type === "convert").points, -5)
  assert.equal(d.entries.find((t) => t.type === "rewardUsed").reward, -1)
  assert.equal(d.list[0].status, "used")
  console.log("Browser flow passed")
} finally {
  await browser.close()
}
