"use client"
import { useState } from "react"
import { signIn, signOut } from "next-auth/react"
import {
  House,
  ClipboardList,
  CalendarDays,
  Settings,
  Plus,
  ChevronRight,
  ChevronLeft,
  ArrowLeftRight,
  Coins,
  Award,
  Palmtree,
  Gift,
  Download,
  LogOut,
  SlidersHorizontal,
  History,
  PenLine,
  Minus,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { branches, slots, totals, statuses, type Entry, type Leave, type Review } from "@/lib/model"
import type { Data } from "@/lib/ledger"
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
        <div className="scene">
          <Brand />
          <h1>{joining ? "회원가입" : "나의 복무 기록"}</h1>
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
                <input type="date" name="enlistmentDate" required />
              </label>
            </>
          )}
          {message && <p role="status">{message}</p>}
          <Button className="primary" disabled={busy}>
            {busy ? (joining ? "가입 중…" : "로그인 중…") : joining ? "가입하기" : "로그인"}
          </Button>
          <Button
            type="button"
            variant="link"
            disabled={busy}
            onClick={() => {
              setJoining(!joining)
              setMessage("")
            }}
          >
            {joining ? "로그인으로 돌아가기" : "회원가입"}
          </Button>
        </form>
      </section>
    </main>
  )
}
const tabs = ["홈", "상벌심의", "휴가", "설정"]
const icons = [House, ClipboardList, CalendarDays, Settings]
const md = (d: string) => d.slice(5).replace("-", ".")
const delta = (n: number) => (n > 0 ? "+" + n : String(n))
function Empty() {
  return <p className="empty">아직 기록이 없어요.</p>
}
export function Dashboard({ data, date }: { data: Data; date: string }) {
  const { prefs, entries, rounds, list } = data
  const [tab, setTab] = useState(0)
  const [history, setHistory] = useState(false)
  const [year, setYear] = useState(+date.slice(0, 4))
  const [editor, open] = useState<EditorState | null>(null)
  const { remaining, points, annual, reward, earned, planned, used, available } = totals(
    entries,
    list,
  )
  const { rate } = prefs
  function go(i: number, log = false) {
    setTab(i)
    setHistory(log)
    window.scrollTo(0, 0)
  }
  const dateLabel = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(new Date(date))
  function entryRow(t: Entry) {
    const Icon =
      t.type === "convert"
        ? ArrowLeftRight
        : t.type === "deduct"
          ? Minus
          : t.type === "reward"
            ? Gift
            : t.type === "annual"
              ? Palmtree
              : t.type === "adjust"
                ? SlidersHorizontal
                : Award
    return (
      <button key={t.id} className="row" onClick={() => open({ op: "entry", item: t })}>
        <i className={t.reward ? "violet" : ""}>
          <Icon />
        </i>
        <span>
          {t.title}
          <small>
            {t.occurredAt.replaceAll("-", ". ")}
            {t.memo && " · " + t.memo}
          </small>
        </span>
        <b className={t.points < 0 && !t.reward ? "negative" : "blue"}>
          {[
            t.points && delta(t.points) + "점",
            t.annual && "연가 " + delta(t.annual) + "일",
            t.reward && "포상 " + delta(t.reward) + "일",
          ]
            .filter(Boolean)
            .join(" · ") || "0점"}
        </b>
      </button>
    )
  }
  function reviewRow(r: Review) {
    const links = entries.filter((t) => t.reviewId === r.id)
    const { points: p, reward: v, annual: a } = totals(links)
    const Icon = v ? Gift : r.status === "none" ? Minus : Award
    return (
      <button
        key={r.id}
        className="row"
        onClick={() => {
          setYear(r.year)
          go(1)
        }}
      >
        <i className={v ? "violet" : ""}>
          <Icon />
        </i>
        <span>
          {r.month}월 {r.round}차 심의
          <small>
            {links.map((t) => t.title).join(" · ") ||
              (r.status === "none" ? "해당 사항 없음" : "기록 완료")}
          </small>
        </span>
        <b className={v ? "purple" : p < 0 ? "negative" : "blue"}>
          {[p && delta(p) + "점", v + a && delta(v + a) + "일"].filter(Boolean).join(" · ") || "—"}
        </b>
      </button>
    )
  }
  function leaveRow(l: Leave) {
    const isAnnual = l.type === "annual"
    const Icon = isAnnual ? Palmtree : Gift
    return (
      <button key={l.id} className="row" onClick={() => open({ op: "leave", item: l })}>
        <i className={isAnnual ? "green" : "violet"}>
          <Icon />
        </i>
        <span>
          {isAnnual ? "연가" : "포상휴가"}
          {l.memo && " · " + l.memo}
          <small>
            {l.startDate.replaceAll("-", ". ")}
            {l.startDate !== l.endDate &&
              " – " +
                (l.startDate.slice(0, 4) === l.endDate.slice(0, 4) ? md(l.endDate) : l.endDate)
                  .replaceAll("-", ". ")
                  .replace(/\.(?! )/g, ". ")}
          </small>
        </span>
        <b>{l.days}일</b>
      </button>
    )
  }
  const summary = (
    <section className="summary">
      <div className="scene">
        <h2>전체 잔여 휴가</h2>
        <strong>
          {remaining}
          <em>일</em>
        </strong>
        <div className="split">
          <span>
            연가 <b>{annual}일</b>
          </span>
          <span>
            포상휴가 <b>{reward}일</b>
          </span>
        </div>
      </div>
      <div className="stats">
        {["사용 예정", "사용 가능", "누적 사용"].map((s, i) => (
          <div key={s}>
            {s}
            <b>{[planned, available, used][i]}일</b>
          </div>
        ))}
      </div>
    </section>
  )
  const pointCard = (
    <section className="points">
      <button className="inline-flex items-center gap-1" onClick={() => go(1, true)}>
        <h2>보유 상점</h2>
        <ChevronRight size={17} />
      </button>
      <div className="flex items-baseline gap-4">
        <strong>
          {points}
          <em>점</em>
        </strong>
        <small>누적 획득 {earned}점</small>
      </div>
      <div className="coin" aria-hidden="true">
        P
      </div>
      <div className="track">
        <div
          style={{ width: (rate ? Math.max(0, Math.min(100, (points / rate) * 100)) : 0) + "%" }}
        />
      </div>
      <div className="flex justify-between gap-2 text-sm">
        {rate ? (
          <>
            <span>
              {points >= rate ? (
                "포상휴가 1일 전환 가능"
              ) : (
                <>
                  포상휴가 1일까지 <b className="blue">{rate - points}점</b>
                </>
              )}
            </span>
            <b>
              {points} / {rate}점
            </b>
          </>
        ) : (
          <button className="blue" onClick={() => go(3)}>
            설정에서 전환 기준을 등록하세요
          </button>
        )}
      </div>
      <Button
        className="soft"
        disabled={!rate || points < rate}
        onClick={() => open({ op: "entry", type: "convert" })}
      >
        <ArrowLeftRight />
        포상휴가 전환
      </Button>
    </section>
  )
  function recent(title: string, i: number, rows: React.ReactNode[]) {
    return (
      <section className="panel">
        <div className="between">
          <h2>{title}</h2>
          <button className="more" onClick={() => go(i)}>
            전체 보기
            <ChevronRight size={15} />
          </button>
        </div>
        {rows.length ? rows : <Empty />}
      </section>
    )
  }
  const records = entries.filter((t) => !t.leaveId)
  const action = tab === 2 ? () => open({ op: "leave" }) : () => open({ op: "entry" })
  return (
    <div className={"shell " + prefs.theme}>
      <header>
        <div>
          <button onClick={() => go(0)}>
            <Brand />
          </button>
          <nav>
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
          <time>
            <CalendarDays size={17} />
            {dateLabel}
          </time>
        </div>
      </header>
      <main>
        <div className="between heading">
          <h1>{tab === 0 ? "나의 현황" : tabs[tab]}</h1>
          {tab !== 3 && (
            <Button className="primary" onClick={action}>
              <Plus />
              {tab === 2 ? "휴가 등록" : "기록 추가"}
            </Button>
          )}
        </div>
        {tab === 0 && (
          <div className="cards">
            {summary}
            {pointCard}
            {recent("최근 상벌심의", 1, rounds.slice(0, 3).map(reviewRow))}
            {recent(
              "최근 휴가 사용",
              2,
              list
                .filter((l) => l.status === "used")
                .slice(0, 3)
                .map(leaveRow),
            )}
          </div>
        )}
        {tab === 1 && (
          <div className="stack">
            <div className="switch">
              {["회차별 심의", "변동 이력"].map((n, i) => (
                <button key={n} aria-pressed={!!i === history} onClick={() => setHistory(!!i)}>
                  {n}
                </button>
              ))}
            </div>
            {history ? (
              <>
                {pointCard}
                <section className="panel">
                  <h2>상점 및 휴가 지급 이력</h2>
                  {records.length ? records.map(entryRow) : <Empty />}
                </section>
              </>
            ) : (
              <>
                <div className="year">
                  <button aria-label="이전 연도" onClick={() => setYear(year - 1)}>
                    <ChevronLeft />
                  </button>
                  {year}년
                  <button aria-label="다음 연도" onClick={() => setYear(year + 1)}>
                    <ChevronRight />
                  </button>
                </div>
                <div className="cards">
                  {slots(year, rounds).map(({ review: r, ...slot }) => (
                    <section className="round" key={slot.month + "-" + slot.round}>
                      <div className="between">
                        <button
                          className="inline-flex items-center gap-2"
                          onClick={() => open({ op: "review", slot, item: r })}
                        >
                          <h2>
                            {slot.month}월 {slot.round}차
                          </h2>
                          <PenLine size={15} />
                        </button>
                        <small className={r ? "blue" : ""}>
                          {!r ? "미입력" : r.status === "none" ? "해당 사항 없음" : "기록 완료"}
                        </small>
                      </div>
                      {r && <small>{[r.reviewDate, r.memo].filter(Boolean).join(" · ")}</small>}
                      {r && entries.filter((t) => t.reviewId === r.id).map(entryRow)}
                      {r?.status !== "none" && (
                        <button
                          className="add"
                          onClick={() =>
                            open(r ? { op: "entry", review: r } : { op: "review", slot })
                          }
                        >
                          <Plus size={16} />
                          {r ? "내역 추가" : "심의 등록"}
                        </button>
                      )}
                    </section>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        {tab === 2 && (
          <div className="cards items-start">
            <div className="stack">
              {summary}
              <section className="panel">
                <div className="between">
                  <h2>휴가 지급 내역</h2>
                  <button
                    className="more blue"
                    onClick={() => open({ op: "entry", type: "annual" })}
                  >
                    <Plus size={16} />
                    휴가 추가
                  </button>
                </div>
                {records.filter((t) => t.annual || t.reward).map(entryRow)}
              </section>
            </div>
            <div className="stack">
              {Object.entries(statuses).map(([k, v]) => {
                const rows = list.filter((l) => l.status === k)
                return (
                  <section className="panel" key={k}>
                    <h2>{v} 휴가</h2>
                    {rows.length ? (
                      (k === "planned" ? rows.reverse() : rows).map(leaveRow)
                    ) : (
                      <Empty />
                    )}
                  </section>
                )
              })}
            </div>
          </div>
        )}
        {tab === 3 && (
          <section className="panel settings">
            <button className="row" onClick={() => open({ op: "settings" })}>
              <SlidersHorizontal />
              <span>
                전환 기준 및 화면 모드
                <small>
                  {rate ? rate + "점당 1일" : "전환 기준 미설정"} ·{" "}
                  {prefs.theme === "dark" ? "다크" : "라이트"}
                </small>
              </span>
              <ChevronRight />
            </button>
            {prefs.branch && prefs.enlistmentDate && (
              <div className="row">
                <CalendarDays />
                <span>
                  복무 정보
                  <small>
                    {prefs.branch} · {prefs.enlistmentDate} 입대
                  </small>
                </span>
              </div>
            )}
            <button className="row" onClick={() => open({ op: "entry", type: "initial" })}>
              <Coins />
              <span>
                초기 보유량 등록<small>상점 · 연가 · 포상휴가를 원장에 추가합니다</small>
              </span>
              <Plus />
            </button>
            {records.filter((t) => t.type === "initial").map(entryRow)}
            <button className="row" onClick={() => go(1, true)}>
              <History />
              변동 이력 관리
            </button>
            <a className="row" href="/api/export" download>
              <Download />
              데이터 내보내기 (JSON)
            </a>
            <button className="row" onClick={() => signOut()}>
              <LogOut />
              로그아웃
            </button>
          </section>
        )}
      </main>
      {editor && <Editor key={editor.op} state={editor} data={data} date={date} change={open} />}
    </div>
  )
}
