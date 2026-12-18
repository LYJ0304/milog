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
  const click = (label) => page.getByText(label, { exact: true }).first().click()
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
  await page.getByText("나의 현황").waitFor()
  assert.equal((await data()).entries.length, 0)
  await click("설정")
  await page.locator(".settings .row").first().click()
  await fill("rate", "5")
  await save()
  await click("상벌심의")
  await click("심의 등록")
  await click("회차 저장 후 기록 추가")
  await fill("amount", "5")
  await fill("title", "테스트")
  await save()
  await click("홈")
  await click("포상휴가 전환")
  await click("전환하기")
  await page.getByRole("dialog").waitFor({ state: "hidden" })
  await click("휴가")
  await click("휴가 등록")
  await select("type", "reward")
  await save()
  const row = page.locator("button.row").filter({ hasText: "포상휴가" }).last()
  await row.click()
  await select("status", "used")
  await save()
  await page.reload()
  const d = await data()
  assert.equal(d.entries.length, 3)
  assert.equal(d.entries.find((t) => t.type === "earn").reviewId, d.rounds[0].id)
  assert.equal(d.entries.find((t) => t.type === "convert").points, -5)
  assert.equal(d.entries.find((t) => t.type === "rewardUsed").reward, -1)
  assert.equal(d.list[0].status, "used")
  console.log("Browser flow passed")
} finally {
  await browser.close()
}
