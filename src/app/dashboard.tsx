"use client"
import { PointsCalculator } from "./points-calculator"
import { OpeningDialog } from "./opening"
import { DateField } from "./date-field"
import { useState, useEffect } from "react"
import { signIn, signOut } from "next-auth/react"
import {
  House,
  ClipboardList,
  CalendarDays,
  Settings,
  Plus,
  ChevronRight,
  Download,
  LogOut,
  History,
  ChevronDown,
  X,
  Pencil,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  branches,
  daysUntilDischarge,
  expectedDischargeDate,
  reviewOverlapsService,
  slots,
  totals,
  openingOf,
  rewardStatus,
  leaveLabels,
  changes,
  koreanDate,
  leaveRange,
  roundName,
  type Slot,
  type Entry,
  type Leave,
  type Review,
} from "@/lib/model"
import type { Data } from "@/lib/ledger"
import { save } from "./actions"
import { Editor, type EditorState } from "./editor"
function Brand() {
  return (
    <strong className="brand">
      <span />
      milog
    </strong>
  )
}
export function Login() {
  const [joining, setJoining] = useState(false)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  return (
    <main className="login">
      <section>
        <div className="intro">
          <Brand />
          <h1>{joining ? "회원가입" : "로그인"}</h1>
        </div>
        <form
          method="post"
          key={String(joining)}
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            const fields = Object.fromEntries(new FormData(e.currentTarget))
            setBusy(true)
            setMessage("")
            let created = false
            try {
              if (joining) {
                const response = await fetch("/api/signup", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(fields),
                })
                if (!response.ok) {
                  setMessage((await response.json()).error)
                  return
                }
                created = true
              }
              const result = await signIn("credentials", {
                username: fields.username,
                password: fields.password,
                redirect: false,
              })
              if (result?.ok && !result.error) {
                location.reload()
                return
              }
              setMessage("아이디와 비밀번호를 확인하거나 잠시 후 다시 시도해 주세요.")
            } catch {
              setMessage("연결을 확인해 주세요.")
            } finally {
              setBusy(false)
            }
            if (created) {
              setJoining(false)
              setMessage("가입이 완료됐어요. 새 계정으로 로그인해 주세요.")
            }
          }}
        >
          {joining && (
            <label>
              이름
              <input autoComplete="name" name="name" required maxLength={50} />
            </label>
          )}
          <label>
            아이디
            <input
              autoComplete="username"
              name="username"
              required
              maxLength={40}
              placeholder={joining ? "영문, 숫자, _ . - 조합으로 3~40자" : undefined}
            />
          </label>
          <label>
            비밀번호
            <input
              autoComplete={joining ? "new-password" : "current-password"}
              name="password"
              type="password"
              required
              minLength={joining ? 8 : undefined}
              placeholder={joining ? "8자 이상, 최대 72바이트" : undefined}
            />
          </label>
          {joining && (
            <>
              <fieldset>
                <legend>군 구분</legend>
                <div className="branch-options">
                  {branches.map((branch) => (
                    <label key={branch}>
                      <input type="radio" name="branch" value={branch} required />
                      <span>{branch}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label>
                입대일
                <DateField name="enlistmentDate" required />
              </label>
              <small>군 구분과 입대일은 설정의 복무 정보에 표시돼요.</small>
            </>
          )}
          {message && <p role="status">{message}</p>}
          <Button className="primary" disabled={busy}>
            {busy ? (joining ? "가입 중…" : "로그인 중…") : joining ? "가입하기" : "로그인"}
          </Button>
          <p className="login-switch">
            {!joining && <span>처음이세요?</span>}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setJoining(!joining)
                setMessage("")
              }}
            >
              {joining ? "로그인으로 돌아가기" : "회원가입"}
            </button>
          </p>
        </form>
      </section>
    </main>
  )
}
const tabs = ["홈", "상벌심의", "휴가", "설정"]
const icons = [House, ClipboardList, CalendarDays, Settings]
const arrow = <ChevronRight size={17} aria-hidden />
const plus = <Plus size={17} aria-hidden />
function leaveType(l: Leave) {
  return leaveLabels[l.type]
}

function ReviewList({
  data,
  date,
  focus,
  open,
  entryRow,
}: {
  data: Data
  date: string
  focus?: Review
  open: (state: EditorState) => void
  entryRow: (t: Entry, readOnly?: boolean) => React.ReactNode
}) {
  const now = Number(date.slice(0, 4))
  const [year, setYear] = useState(focus?.year ?? now)
  const [expanded, setExpanded] = useState(focus?.id)
  const [targetMonth, setTargetMonth] = useState(focus?.month)
  const { branch, enlistmentDate } = data.prefs
  const dischargeDate = expectedDischargeDate(branch, enlistmentDate)
  const first =
    dischargeDate && enlistmentDate
      ? Number(enlistmentDate.slice(0, 4))
      : Math.max(1900, Math.min(now - 5, year - 5))
  const latest = dischargeDate
    ? Number(dischargeDate.slice(0, 4))
    : Math.min(9999, Math.max(now + 1, year + 1))
  const visibleYear = Math.min(latest, Math.max(first, year))
  const rounds = slots(visibleYear, data.rounds).filter(
    ({ review, ...slot }) =>
      !enlistmentDate ||
      !dischargeDate ||
      reviewOverlapsService(slot, review?.reviewDate, enlistmentDate, dischargeDate),
  )
  const months = [...new Set(rounds.map(({ month }) => month))]
  const currentMonth = Number(date.slice(5, 7))
  const currentMonthVisible = visibleYear === now && months.includes(currentMonth)
  const scrollMonth = targetMonth ?? (currentMonthVisible ? currentMonth : months[0])
  useEffect(() => {
    if (scrollMonth) {
      document.getElementById("month-" + scrollMonth)?.scrollIntoView({ block: "start" })
    }
  }, [scrollMonth, visibleYear])
  function row(slot: Slot, review?: Review) {
    const items = review ? data.entries.filter((t) => t.reviewId === review.id) : []
    const active = !!review && expanded === review.id
    const label = !review
      ? "미입력"
      : review.status === "none"
        ? "해당 사항 없음"
        : items.map((t) => t.title).join(" · ") || "기록 완료"
    return (
      <div key={slot.round} className="slot">
        <div className="review-row">
          <button
            className="row"
            aria-expanded={review ? active : undefined}
            aria-label={roundName(slot) + " " + label}
            onClick={() =>
              review ? setExpanded(active ? undefined : review.id) : open({ op: "entry", slot })
            }
          >
            <b>{slot.round}차</b>
            <span className={items.length ? "" : "muted"}>{label}</span>
            <b className="delta">{changes(items)}</b>
            {review ? <ChevronDown size={17} className={active ? "rotate-180" : ""} /> : plus}
          </button>
          {review?.status === "done" && items.length > 0 && (
            <button
              type="button"
              className="review-edit"
              aria-label={roundName(slot) + " 내역 편집"}
              title="내역 편집"
              onClick={() => open({ op: "entry", review, editRound: true })}
            >
              <Pencil size={17} />
            </button>
          )}
        </div>
        {active && (
          <div className="detail">
            <div className="between">
              <small>
                {review.reviewDate
                  ? koreanDate(review.reviewDate)
                  : review.status === "none"
                    ? "해당 사항 없음"
                    : "기록 완료"}
              </small>
              <button className="link" onClick={() => open({ op: "review", item: review })}>
                회차 수정
              </button>
            </div>
            {review.memo && <p>{review.memo}</p>}
            {items.map((entry) => entryRow(entry, true))}
            {review.status === "done" && (
              <button className="link" onClick={() => open({ op: "entry", review })}>
                {plus}내역 추가
              </button>
            )}
          </div>
        )}
      </div>
    )
  }
  return (
    <>
      <div className="year between">
        <select
          aria-label="연도"
          value={visibleYear}
          onChange={(e) => {
            setTargetMonth(undefined)
            setYear(+e.target.value)
            setExpanded(undefined)
          }}
        >
          {Array.from({ length: latest - first + 1 }, (_, i) => (
            <option key={i} value={latest - i}>
              {latest - i}년
            </option>
          ))}
        </select>
        <button
          className="link"
          disabled={
            !!dischargeDate && !!enlistmentDate && (date < enlistmentDate || date > dischargeDate)
          }
          onClick={() => {
            setTargetMonth(undefined)
            setYear(now)
            document.getElementById("month-" + Number(date.slice(5, 7)))?.scrollIntoView()
          }}
        >
          이번 달
        </button>
      </div>
      {months.map((month) => (
        <section key={month} className="month" id={"month-" + month}>
          <h2>{month}월</h2>
          {rounds
            .filter((slot) => slot.month === month)
            .map(({ review, ...slot }) => row(slot, review))}
        </section>
      ))}
      {!months.length && <p className="muted">표시할 상벌심의 회차가 없어요.</p>}
    </>
  )
}
export function Dashboard({ data, date }: { data: Data; date: string }) {
  const { prefs, entries, rounds, list } = data
  const [tab, setTab] = useState(0)
  const [history, setHistory] = useState(false)
  const [focus, setFocus] = useState<Review>()
  const [calculatorOpen, setCalculatorOpen] = useState(false)
  const [editor, open] = useState<EditorState | null>(null)
  const [showOpening, setOpening] = useState(
    !prefs.onboardingCompletedAt && !prefs.onboardingSkippedAt,
  )
  const [warning, setWarning] = useState("")
  const [savingTheme, setSavingTheme] = useState(false)
  const darkMode = prefs.theme === "dark"

  async function toggleTheme() {
    setSavingTheme(true)
    try {
      const result = await save({ op: "settings", theme: darkMode ? "light" : "dark" })
      if (result.error) setWarning(result.error)
    } catch {
      setWarning("연결을 확인하고 다시 시도해 주세요.")
    } finally {
      setSavingTheme(false)
    }
  }
  const opening = openingOf(entries)
  const balance = totals(entries, list)
  const {
    remaining,
    points,
    annual,
    reward,
    comfort,
    earned,
    planned,
    used,
    available,
    rewardUsed,
    rewardAcquired,
    initialUsed,
  } = balance
  const { rate } = prefs
  const { limit, missing, convertible, target, equivalent, needed } = rewardStatus(
    prefs.branch,
    rate,
    balance,
  )
  const year = Number(date.slice(0, 4))
  const remainingService = daysUntilDischarge(prefs.branch, prefs.enlistmentDate, date)
  const weekday = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    weekday: "long",
  }).format(new Date(date))
  const records = entries.filter((t) => !t.leaveId)
  const initial = records.filter((t) => t.type === "initial" && t.initialUsed === null)
  const grants = records.filter((t) => t.annual || t.reward || t.comfort || t.type === "reward")
  const plannedLeaves = list.filter((l) => l.status === "planned").reverse()
  const next = plannedLeaves[0]
  const completed = list.filter((l) => l.status === "used")
  const cancelled = list.filter((l) => l.status === "cancelled")
  const empty = !entries.length && !rounds.length && !list.length
  function go(i: number, log = false, r?: Review) {
    setFocus(r)
    setTab(i)
    setHistory(log)
    window.scrollTo(0, 0)
  }
  const addEntry = () => open({ op: "entry" })
  const addLeave = () => open({ op: "leave" })
  const addInitial = () => setOpening(true)
  function entryRow(t: Entry, readOnly = false) {
    const content = (
      <>
        <span>
          {t.title}
          <small>
            {koreanDate(t.occurredAt, year)}
            {t.requestedReward != null &&
              t.requestedReward > t.reward &&
              " · 지급 " +
                t.requestedReward +
                "일 중 한도 초과 " +
                (t.requestedReward - t.reward) +
                "일"}
            {t.included && " · " + changes([{ ...t, included: false }])}
            {t.memo && " · " + t.memo}
          </small>
        </span>
        <b className="delta">{changes([t])}</b>
      </>
    )
    if (readOnly)
      return (
        <div key={t.id} className="row">
          {content}
        </div>
      )
    return (
      <button
        key={t.id}
        className="row"
        onClick={() => (t.id === opening?.id ? addInitial() : open({ op: "entry", item: t }))}
      >
        {content}
      </button>
    )
  }
  function leaveRow(l: Leave, home = false) {
    return (
      <button key={l.id} className="row" onClick={() => open({ op: "leave", item: l })}>
        <span>
          {leaveType(l)}
          {home ? " 사용" : l.memo && " · " + l.memo}
          <small>
            {leaveRange(l, year)}
            {l.included && " · 초기값 포함"}
          </small>
        </span>
        <b>
          {l.status === "used" && !l.included ? "−" : ""}
          {l.days}일
        </b>
      </button>
    )
  }
  function reviewRow(r: Review, items: Entry[]) {
    const { points: p, reward: v, annual: a, comfort: c } = totals(items)
    const desc = items.length
      ? items
          .map((t) =>
            items.length > 1 && t.points
              ? t.title + " " + (t.points > 0 ? "+" : "") + t.points + "점"
              : t.title,
          )
          .join(" · ")
      : r.status === "none"
        ? "해당 사항 없음"
        : "기록 완료"
    return (
      <button key={r.id} className="row" onClick={() => go(1, false, r)}>
        <span>
          {r.year !== year && r.year + "년 "}
          {roundName(r)} 심의<small>{desc}</small>
        </span>
        <b className={p > 0 || v > 0 || a > 0 || c > 0 ? "delta blue" : "delta"}>
          {changes(items)}
        </b>
      </button>
    )
  }
  function recent() {
    const seoulDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" })
    const events = [
      ...rounds.map((r) => {
        const items = records.filter((t) => t.reviewId === r.id)
        return {
          date: r.reviewDate ?? items[0]?.occurredAt ?? seoulDate.format(r.createdAt),
          row: reviewRow(r, items),
        }
      }),
      ...completed.map((l) => ({ date: l.startDate, row: leaveRow(l, true) })),
      ...records
        .filter((t) => !t.reviewId && t.type !== "initial")
        .map((t) => ({ date: t.occurredAt, row: entryRow(t) })),
    ]
    return events
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6)
      .map((e) => e.row)
  }
  const summary = (
    <section className="balance">
      <div className="between">
        <h2>남은 휴가</h2>
        {tab === 2 && (
          <button className="link" onClick={addLeave}>
            {plus}휴가 일정 등록
          </button>
        )}
      </div>
      <div className="between">
        <strong>
          {remaining}
          <em>일</em>
        </strong>
      </div>
      <div className="split">
        <span>
          연가 <b>{annual}일</b>
        </span>
        <span>
          포상휴가 <b>{reward}일</b>
        </span>
        <span>
          위로휴가 <b>{comfort}일</b>
        </span>
      </div>
      {tab === 0 && next && (
        <button className="upcoming" onClick={() => open({ op: "leave", item: next })}>
          <CalendarDays size={22} />
          <span>
            {leaveRange(next, year)} · {leaveType(next)} {next.days}일
            <small>
              예정 {planned}일 제외 · {available}일 사용 가능
            </small>
          </span>
          {arrow}
        </button>
      )}
      {!showOpening && !opening && (empty || prefs.onboardingSkippedAt) && (
        <button className="upcoming" onClick={addInitial}>
          지금 가진 상점과 휴가 입력하기{arrow}
        </button>
      )}
      <div className="between info">
        <span>
          누적 사용 {used}일{tab === 0 && !next && !empty && " · 사용 가능 " + available + "일"}
        </span>
        {tab === 0 ? (
          <button className="link muted" onClick={() => go(2)}>
            휴가 내역 {arrow}
          </button>
        ) : (
          <span>
            예정 {planned}일 · 사용 가능 {available}일
          </span>
        )}
      </div>
    </section>
  )
  const pointsView = (
    <section className="points">
      <div className="between">
        <h2>보유 상점</h2>
        {history ? (
          <b>{points}점</b>
        ) : (
          <button className="amount" onClick={() => go(1, true)}>
            {points}점 {arrow}
          </button>
        )}
      </div>
      {rate && missing !== 0 && (
        <progress
          aria-label="포상휴가 전환 진행률"
          max={rate}
          value={Math.max(0, Math.min(points, rate))}
        />
      )}
      <div className="between info">
        {missing === 0 ? (
          <span>상점은 계속 쌓여요</span>
        ) : rate ? (
          <span>
            {rate}점당 1일 ·{" "}
            <b className="blue">
              {convertible ? convertible + "일 전환 가능" : rate - points + "점 더 필요"}
            </b>
          </span>
        ) : (
          <button className="link" onClick={() => open({ op: "settings" })}>
            전환 기준 설정 {arrow}
          </button>
        )}
        <span>
          {opening ? "초기값 제외" : "누적"} 획득 {earned}점
        </span>
      </div>
      {convertible > 0 && (
        <button className="link" onClick={() => open({ op: "entry", type: "convert" })}>
          포상휴가 전환 {arrow}
        </button>
      )}
    </section>
  )
  const rows = tab === 0 ? recent() : []
  return (
    <div className={"shell " + prefs.theme}>
      <header>
        <div>
          <button onClick={() => go(0)}>
            <Brand />
          </button>
          <nav aria-label="주 메뉴">
            {tabs.map((name, i) => {
              const Icon = icons[i]
              return (
                <button
                  key={name}
                  aria-current={i === tab ? "page" : undefined}
                  onClick={() => go(i)}
                >
                  <Icon />
                  {name}
                </button>
              )
            })}
          </nav>
          {tab === 0 ? (
            remainingService !== null && (
              <span className="discharge-countdown">
                {remainingService < 0 ? "전역" : `전역까지 D-${remainingService}`}
              </span>
            )
          ) : (
            <time dateTime={date}>
              {koreanDate(date, year)} {weekday}
            </time>
          )}
        </div>
      </header>
      <main className={tab === 0 ? "home" : tab === 2 ? "leaves" : "single"}>
        {tab === 0 && (
          <>
            <h1 className="sr-only">홈</h1>
            <div className="overview">
              {summary}
              {pointsView}
              {limit && (
                <section className="goal">
                  <div className="between">
                    <h2>누적 포상휴가</h2>
                    <b>
                      {rewardAcquired}일 <span className="muted">/ {limit}일</span>
                    </b>
                  </div>
                  <progress
                    aria-label="육군 포상휴가 달성률"
                    max={limit}
                    value={Math.min(limit, rewardAcquired)}
                  />
                  <div className="between info">
                    <span>
                      사용 {rewardUsed}일 · 보유 {reward}일 · 남은 한도 {missing}일
                    </span>
                    <b className="blue">{Math.min(100, (rewardAcquired * 100) / limit)}%</b>
                  </div>
                  {target && (
                    <div className="between info">
                      <span>
                        상점 환산 {equivalent} / {target}점
                      </span>
                      <span>
                        {needed
                          ? "목표까지 " + needed + "점"
                          : missing
                            ? "전환 시 한도 달성"
                            : "한도 달성"}
                      </span>
                    </div>
                  )}
                </section>
              )}
            </div>
            <section className="recent">
              <div className="between">
                <h2>최근 기록</h2>
                <button className="link" onClick={addEntry}>
                  {plus}기록 추가
                </button>
              </div>
              {rows.length ? (
                rows
              ) : (
                <p className="empty">상벌심의와 휴가 사용 기록이 여기에 표시돼요.</p>
              )}
            </section>
          </>
        )}
        {tab === 1 && (
          <>
            <div className="review-head">
              <div className="between">
                <h1>상벌심의</h1>
                <button className="link" onClick={addEntry}>
                  {plus}기록 추가
                </button>
              </div>
              <div className="switch">
                {["회차별 심의", "변동 이력"].map((name, i) => (
                  <button key={name} aria-pressed={history === !!i} onClick={() => go(1, !!i)}>
                    {name}
                  </button>
                ))}
              </div>
            </div>
            {history ? (
              <>
                {pointsView}
                <section>
                  <h2>상점 및 휴가 지급 이력</h2>
                  {records.length ? (
                    records.map((entry) => entryRow(entry))
                  ) : (
                    <p className="empty">아직 변동 내역이 없어요.</p>
                  )}
                </section>
              </>
            ) : (
              <ReviewList date={date} data={data} focus={focus} open={open} entryRow={entryRow} />
            )}
          </>
        )}
        {tab === 2 && (
          <>
            <div>
              <h1 className="sr-only">휴가</h1>
              {summary}
              <section>
                <h2>예정된 휴가</h2>
                {next ? (
                  plannedLeaves.map((l) => leaveRow(l))
                ) : (
                  <p className="empty">예정된 휴가가 없어요.</p>
                )}
              </section>
            </div>
            <div>
              {(completed.length > 0 || initialUsed > 0) && (
                <section>
                  <h2>사용 내역</h2>
                  {initialUsed > 0 && (
                    <button className="row" onClick={addInitial}>
                      <span>
                        기준일까지 사용한 포상휴가<small>초기 기록</small>
                      </span>
                      <b>{initialUsed}일</b>
                    </button>
                  )}
                  {completed.map((l) => leaveRow(l))}
                </section>
              )}
              <section>
                <div className="between">
                  <h2>지급 내역</h2>
                  <button className="link" onClick={() => open({ op: "entry", type: "annual" })}>
                    {plus}받은 휴가 입력
                  </button>
                </div>
                {grants.map((entry) => entryRow(entry))}
              </section>
              {!!cancelled.length && (
                <details>
                  <summary>취소 내역 ({cancelled.length})</summary>
                  {cancelled.map((l) => leaveRow(l))}
                </details>
              )}
            </div>
          </>
        )}
        {tab === 3 && (
          <div className="settings">
            <h1>설정</h1>
            <section>
              <h2>계정</h2>
              <button type="button" className="row" onClick={() => open({ op: "serviceProfile" })}>
                복무 정보
                <small>
                  {prefs.branch ?? "미설정"}
                  {prefs.enlistmentDate && " · " + koreanDate(prefs.enlistmentDate) + " 입대"}
                </small>
                {arrow}
              </button>
            </section>
            <section>
              <h2>상점 및 휴가</h2>
              <button type="button" className="row" onClick={() => setCalculatorOpen(true)}>
                상점 계산기{arrow}
              </button>
              <button className="row" onClick={() => open({ op: "settings" })}>
                전환 기준<small>{rate ? rate + "점당 1일" : "미설정"}</small>
                {arrow}
              </button>
              <button className="row" onClick={addInitial}>
                초기 기록
                <small>{opening ? koreanDate(opening.occurredAt) + " 기준" : "입력하기"}</small>
                {arrow}
              </button>
              {initial.map((entry) => entryRow(entry))}
            </section>
            <section>
              <h2>화면</h2>
              <button
                type="button"
                className="row theme-control"
                role="switch"
                aria-label="다크 모드"
                aria-checked={darkMode}
                disabled={savingTheme}
                onClick={toggleTheme}
              >
                화면 모드<small>{darkMode ? "다크" : "라이트"}</small>
                <span className="theme-track" aria-hidden="true" />
              </button>
            </section>
            <section>
              <h2>데이터</h2>
              <button className="row" onClick={() => go(1, true)}>
                <History />
                변동 이력{arrow}
              </button>
              <a className="row" href="/api/export" download>
                <Download />
                데이터 내보내기 (JSON)
              </a>
            </section>
            <button className="row muted" onClick={() => signOut()}>
              <LogOut />
              로그아웃
            </button>
          </div>
        )}
      </main>
      {tab === 0 && (
        <details
          className="home-add"
          onKeyDown={(event) => {
            if (event.key === "Escape" && event.currentTarget.open) {
              event.currentTarget.open = false
              event.currentTarget.querySelector("summary")?.focus()
            }
          }}
        >
          <summary aria-label="추가 메뉴">
            <Plus size={26} aria-hidden="true" />
            <X size={24} aria-hidden="true" />
          </summary>
          <div className="home-add-actions">
            <button
              type="button"
              onClick={(event) => {
                const menu = event.currentTarget.closest("details")
                if (menu) menu.open = false
                addEntry()
              }}
            >
              기록 추가
            </button>
            <button
              type="button"
              onClick={(event) => {
                const menu = event.currentTarget.closest("details")
                if (menu) menu.open = false
                addLeave()
              }}
            >
              휴가 계획
            </button>
          </div>
        </details>
      )}
      {calculatorOpen && (
        <PointsCalculator
          userId={prefs.userId}
          theme={prefs.theme}
          close={() => setCalculatorOpen(false)}
        />
      )}
      {showOpening && <OpeningDialog data={data} date={date} close={() => setOpening(false)} />}
      {warning && (
        <div role="alert" className="notice">
          <span>{warning}</span>
          <button onClick={() => setWarning("")}>확인</button>
        </div>
      )}
      {editor && (
        <Editor
          onWarning={setWarning}
          key={editor.op}
          state={editor}
          data={data}
          date={date}
          change={open}
        />
      )}
    </div>
  )
}
