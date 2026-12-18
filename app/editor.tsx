"use client"
import * as Dialog from "@radix-ui/react-dialog"
import { X, Trash2 } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { save } from "./actions"
import { labels, statuses, totals, type Entry, type Leave, type Review } from "@/lib/model"
import type { Data } from "@/lib/ledger"
export type EditorState =
  | { op: "entry"; item?: Entry; type?: Entry["type"]; review?: Review }
  | { op: "review"; slot: Pick<Review, "year" | "month" | "round">; item?: Review }
  | { op: "leave"; item?: Leave }
  | { op: "settings" }
export function Editor({
  state: s,
  data,
  date,
  change,
}: {
  state: EditorState
  data: Data
  date: string
  change: (s: EditorState | null) => void
}) {
  const entry = s.op === "entry" ? s.item : undefined
  const leave = s.op === "leave" ? s.item : undefined
  const review = s.op === "review" ? s.item : undefined
  const item = "item" in s ? s.item : undefined
  const [id] = useState(() => item?.id ?? crypto.randomUUID())
  const [kind, setKind] = useState<string>(entry?.type || (s.op === "entry" && s.type) || "earn")
  const [start, setStart] = useState(leave?.startDate || date)
  const [end, setEnd] = useState(leave?.endDate || date)
  const [days, setDays] = useState(String(leave?.days ?? 1))
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState(review?.status || "done")
  const rate = entry?.type === "convert" ? entry.rate : data.prefs.rate
  const disabled =
    s.op === "entry" &&
    kind === "convert" &&
    entry?.type !== "convert" &&
    (!rate || totals(data.entries).points - (entry?.points ?? 0) < rate)
  async function submit(form: FormData, remove = false) {
    if (busy) return
    setBusy(true)
    const values = Object.fromEntries(form)
    const raw = {
      ...values,
      id,
      edit: !!item,
      op: s.op,
      expectedRate: rate,
      rate: values.rate || null,
      reviewId: values.reviewId || null,
      reviewDate: values.reviewDate || null,
      ...(s.op === "review" ? s.slot : {}),
    }
    try {
      const message = await save(remove ? { op: "delete", target: s.op, id } : raw)
      if (message) {
        setError(message)
        return
      }
      if (!remove && s.op === "review" && !item && status === "done") {
        change({
          op: "entry",
          review: { ...s.slot, id, status, reviewDate: raw.reviewDate as string | null } as Review,
        })
      } else change(null)
    } catch {
      setError("연결을 확인하고 다시 시도해 주세요.")
    } finally {
      setBusy(false)
    }
  }
  function range(a: string, b: string) {
    setStart(a)
    setEnd(b)
    if (a && b) setDays(String(Math.max(1, 1 + (Date.parse(b) - Date.parse(a)) / 86400000)))
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v && !busy) change(null)
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className={"sheet " + data.prefs.theme} aria-describedby={undefined}>
          <div className="flex items-center justify-between">
            <Dialog.Title>
              {s.op === "settings"
                ? "환경 설정"
                : s.op === "review"
                  ? s.slot.month + "월 " + s.slot.round + "차 심의"
                  : s.op === "leave"
                    ? "휴가 " + (item ? "수정" : "등록")
                    : "기록 " + (item ? "수정" : "추가")}
            </Dialog.Title>
            <Dialog.Close aria-label="닫기">
              <X />
            </Dialog.Close>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              submit(new FormData(e.currentTarget))
            }}
          >
            {s.op === "settings" && (
              <>
                <label>
                  포상휴가 1일 전환 기준 (점)
                  <input
                    name="rate"
                    type="number"
                    min="1"
                    placeholder="미설정"
                    defaultValue={data.prefs.rate ?? ""}
                  />
                </label>
                <label>
                  화면 모드
                  <select name="theme" defaultValue={data.prefs.theme}>
                    <option value="light">라이트</option>
                    <option value="dark">다크</option>
                  </select>
                </label>
              </>
            )}
            {s.op === "review" && (
              <>
                <label>
                  상태
                  <select name="status" value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="done">기록 완료</option>
                    <option value="none">해당 사항 없음</option>
                  </select>
                </label>
                <label>
                  심의 날짜 (선택)
                  <input type="date" name="reviewDate" defaultValue={review?.reviewDate || ""} />
                </label>
              </>
            )}
            {s.op === "entry" && (
              <>
                <label>
                  기록 유형
                  <select name="type" value={kind} onChange={(e) => setKind(e.target.value)}>
                    {Object.entries(labels)
                      .slice(0, 7)
                      .map(([k, v]) => (
                        <option key={k} value={k} disabled={k === "convert" && !rate}>
                          {v}
                        </option>
                      ))}
                  </select>
                </label>
                {kind === "initial" ? (
                  <div className="flex gap-2">
                    {(["points", "annual", "reward"] as const).map((k, i) => (
                      <label key={k}>
                        {["상점", "연가", "포상휴가"][i]}
                        <input
                          name={k}
                          type="number"
                          min="0"
                          defaultValue={entry?.type === "initial" ? entry[k] : 0}
                        />
                      </label>
                    ))}
                  </div>
                ) : kind === "convert" ? (
                  <p>
                    {rate
                      ? rate + "점 차감 → 포상휴가 1일 추가" + (disabled ? " · 상점 부족" : "")
                      : "설정에서 전환 기준을 입력하세요."}
                  </p>
                ) : (
                  <label>
                    {kind === "annual" || kind === "reward"
                      ? "휴가 일수"
                      : kind === "adjust"
                        ? "조정 상점 (차감 시 음수)"
                        : "점수"}
                    <input
                      key={kind}
                      name="amount"
                      type="number"
                      required
                      min={kind === "adjust" ? undefined : 1}
                      defaultValue={
                        entry && entry.type === kind
                          ? kind === "adjust"
                            ? entry.points
                            : Math.abs(entry.points || entry.annual || entry.reward)
                          : 1
                      }
                    />
                  </label>
                )}
                <label>
                  사유
                  <input
                    name="title"
                    maxLength={100}
                    placeholder={labels[kind as Entry["type"]]}
                    defaultValue={entry?.title}
                  />
                </label>
                <label>
                  발생일
                  <input
                    type="date"
                    required
                    name="occurredAt"
                    defaultValue={entry?.occurredAt || s.review?.reviewDate || date}
                  />
                </label>
                <label>
                  연결할 상벌심의
                  <select name="reviewId" defaultValue={entry?.reviewId || s.review?.id || ""}>
                    <option value="">연결 안 함</option>
                    {[
                      ...data.rounds,
                      ...(s.review && !data.rounds.some((r) => r.id === s.review?.id)
                        ? [s.review]
                        : []),
                    ]
                      .filter((r) => r.status === "done")
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.year}년 {r.month}월 {r.round}차
                        </option>
                      ))}
                  </select>
                </label>
              </>
            )}
            {s.op === "leave" && (
              <>
                <label>
                  휴가 유형
                  <select name="type" defaultValue={leave?.type}>
                    <option value="annual">연가</option>
                    <option value="reward">포상휴가</option>
                  </select>
                </label>
                <label>
                  상태
                  <select name="status" defaultValue={leave?.status}>
                    {Object.entries(statuses).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex gap-2">
                  <label>
                    시작일
                    <input
                      type="date"
                      required
                      name="startDate"
                      value={start}
                      onChange={(e) =>
                        range(e.target.value, end < e.target.value ? e.target.value : end)
                      }
                    />
                  </label>
                  <label>
                    종료일
                    <input
                      type="date"
                      required
                      min={start}
                      name="endDate"
                      value={end}
                      onChange={(e) => range(start, e.target.value)}
                    />
                  </label>
                </div>
                <label>
                  차감 일수
                  <input
                    type="number"
                    min="1"
                    name="days"
                    required
                    value={days}
                    onChange={(e) => setDays(e.target.value)}
                  />
                </label>
              </>
            )}
            {s.op !== "settings" && (
              <label>
                메모 (선택)
                <input
                  name="memo"
                  defaultValue={item?.memo}
                  maxLength={500}
                  placeholder="민감한 정보는 입력하지 마세요"
                />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="flex gap-3">
              {item && (
                <button
                  type="button"
                  className="danger"
                  disabled={busy}
                  aria-label="삭제"
                  onClick={() => {
                    if (
                      confirm(
                        s.op === "review"
                          ? "연결된 변동 기록까지 모두 삭제할까요?"
                          : "이 기록을 삭제할까요?",
                      )
                    )
                      submit(new FormData(), true)
                  }}
                >
                  <Trash2 size={20} />
                </button>
              )}
              <Button disabled={busy || disabled} className="primary flex-1">
                {busy
                  ? "저장 중…"
                  : s.op === "review" && !item && status === "done"
                    ? "회차 저장 후 기록 추가"
                    : s.op === "entry" && kind === "convert" && !entry
                      ? "전환하기"
                      : "저장하기"}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
