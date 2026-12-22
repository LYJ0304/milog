"use client"
import { ConversionFields } from "./conversion-fields"
import { DateField } from "./date-field"
import * as Dialog from "@radix-ui/react-dialog"
import { X, Trash2 } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { save } from "./actions"
import {
  branches,
  labels,
  statuses,
  totals,
  openingOf,
  rewardStatus,
  leaveLabels,
  roundName,
  slots,
  type Slot,
  type Entry,
  type Leave,
  type Review,
} from "@/lib/model"
import type { Data } from "@/lib/ledger"
export type EditorState =
  | {
      op: "entry"
      item?: Entry
      type?: Entry["type"]
      review?: Review
      slot?: Slot
      editRound?: boolean
    }
  | { op: "review"; item: Review }
  | { op: "leave"; item?: Leave }
  | { op: "settings" }
  | { op: "serviceProfile" }
const batchKinds = {
  earn: "상점 등록",
  convert: "포상휴가 전환",
  deduct: "벌점 등록",
  reward: "포상휴가 지급",
  comfort: "위로휴가 지급",
}

type RecordDraft = {
  id: string
  type: keyof typeof batchKinds | "annual" | "adjust"
  original?: Entry
}

function newRecord(): RecordDraft {
  return { id: crypto.randomUUID(), type: "earn" }
}

function recordAmount(entry: Entry) {
  if (entry.type === "convert") return entry.reward
  if (entry.type === "adjust") return entry.points
  return (
    entry.requestedReward ??
    (Math.abs(entry.points || entry.annual || entry.reward || entry.comfort) || 1)
  )
}

export function Editor({
  state: s,
  data,
  date,
  change,
  onWarning,
}: {
  state: EditorState
  data: Data
  date: string
  onWarning: (message: string) => void
  change: (s: EditorState | null) => void
}) {
  const entry = s.op === "entry" ? s.item : undefined
  const leave = s.op === "leave" ? s.item : undefined
  const review = s.op === "review" ? s.item : undefined
  const item = "item" in s ? s.item : undefined
  const slot = s.op === "entry" ? s.slot : undefined
  const context = slot ?? (s.op === "entry" ? s.review : review)
  const [id] = useState(() => item?.id ?? crypto.randomUUID())
  const [kind, setKind] = useState<Entry["type"]>(
    entry?.type || (s.op === "entry" && s.type) || "earn",
  )
  const batch = s.op === "entry" && !entry && !s.type
  const editingRound = s.op === "entry" && s.editRound && s.review
  const [originalRecords] = useState(() =>
    editingRound
      ? data.entries
          .filter(
            (entry) =>
              entry.reviewId === editingRound.id &&
              !entry.leaveId &&
              entry.initialUsed === null &&
              (entry.type in batchKinds || entry.type === "annual" || entry.type === "adjust"),
          )
          .reverse()
      : [],
  )
  const [records, setRecords] = useState<RecordDraft[]>(() =>
    editingRound
      ? originalRecords.map((entry) => ({
          id: entry.id,
          type: entry.type as RecordDraft["type"],
          original: entry,
        }))
      : batch
        ? [newRecord()]
        : [],
  )
  const [start, setStart] = useState(leave?.startDate || date)
  const [end, setEnd] = useState(leave?.endDate || date)
  const [days, setDays] = useState(String(leave?.days ?? 1))
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState(review?.status || "done")
  const rate = entry?.type === "convert" ? entry.rate : data.prefs.rate
  const noEntry = slot && status === "none"
  const opening = openingOf(data.entries)
  const [leaveStatus, setLeaveStatus] = useState(leave?.status ?? "planned")
  const [occurred, setOccurred] = useState(
    entry?.occurredAt ??
      (s.op === "entry" ? s.review?.reviewDate : null) ??
      (context ? undefined : date),
  )
  const entryMonth = (occurred || date).slice(0, 7)
  const [entryYear, entryMonthNumber] = entryMonth.split("-").map(Number)
  const monthlySlots =
    s.op === "entry" && !entry && !context
      ? slots(entryYear, data.rounds)
          .filter(({ month }) => month === entryMonthNumber)
          .reverse()
      : []
  const [override, setOverride] = useState(entry?.included ?? leave?.included)
  const eligible =
    opening &&
    ((s.op === "entry" && !noEntry && kind !== "initial") ||
      (s.op === "leave" && leaveStatus === "used"))
  // An undated round can only suggest inclusion if its entire month predates the opening.
  const roundMonth = context && context.year + "-" + String(context.month).padStart(2, "0")
  const recordDate = s.op === "leave" ? end : occurred
  const historical =
    opening &&
    (recordDate
      ? recordDate < opening.occurredAt
      : roundMonth && roundMonth < opening.occurredAt.slice(0, 7))
  const included = !!eligible && (override ?? !!historical)
  const balance = totals(data.entries.filter((t) => t.id !== entry?.id))
  const { convertible } = rewardStatus(data.prefs.branch, rate, balance)
  const [conversionDays, setConversionDays] = useState(
    String(entry?.type === "convert" ? entry.reward : 1),
  )
  const [draftAmounts, setDraftAmounts] = useState<Record<string, string>>({})
  const updateAmount = (id: string, amount: string) =>
    setDraftAmounts((amounts) => ({ ...amounts, [id]: amount }))
  const readAmount = (record: RecordDraft) =>
    draftAmounts[record.id] ??
    String(record.original?.type === record.type ? recordAmount(record.original) : 1)
  const retainedDays = entry?.type === "convert" && !entry.included ? entry.reward : 0
  const conversionLimit = Math.max(convertible, retainedDays)
  const disabled =
    !batch &&
    !noEntry &&
    s.op === "entry" &&
    kind === "convert" &&
    (!rate || (!included && Number(conversionDays) > conversionLimit))
  // The server applies deletes first, then each changed row in its displayed order.
  let draftPoints =
    balance.points -
    originalRecords
      .filter((original) => !original.included && !records.some(({ id }) => id === original.id))
      .reduce((points, original) => points + original.points, 0)
  const conversionPreviews = []
  for (const record of records) {
    const amount = readAmount(record)
    const originalPoints = record.original && !record.original.included ? record.original.points : 0
    const before = draftPoints - originalPoints
    const alreadyIncluded = record.original?.included ?? included
    const conversionRate = record.original?.type === "convert" ? record.original.rate : rate
    const pointsDelta =
      record.type === "convert"
        ? -Number(amount) * (conversionRate ?? 0)
        : record.type === "deduct"
          ? -Number(amount)
          : record.type === "earn" || record.type === "adjust"
            ? Number(amount)
            : 0
    draftPoints = before + (alreadyIncluded ? 0 : pointsDelta)
    conversionPreviews.push({ record, amount, before, conversionRate, alreadyIncluded })
  }
  async function submit(form: FormData, remove = false) {
    if (busy) return
    setBusy(true)
    const values = Object.fromEntries(form)
    const reviewDate = values.reviewDate || null
    const selectedSlot = monthlySlots.find(
      ({ round, review }) => !review && values.reviewId === `new-${round}`,
    )
    const newReview = slot
      ? { ...slot, reviewDate }
      : selectedSlot && {
          year: selectedSlot.year,
          month: selectedSlot.month,
          round: selectedSlot.round,
          reviewDate: null,
        }
    const reviewId = selectedSlot ? null : values.reviewId || null
    const batchItems = records.flatMap((record) => {
      const title = String(values[`${record.id}-title`] ?? "").trim()
      const amount = Number(values[`${record.id}-amount`] ?? 1)
      const original = record.original
      if (
        original &&
        record.type === original.type &&
        title === original.title &&
        amount === recordAmount(original)
      )
        return []
      return [
        {
          id: record.id,
          type: record.type,
          title,
          amount,
          version: original?.updatedAt.toISOString(),
        },
      ]
    })
    const raw =
      s.op === "serviceProfile"
        ? { op: s.op, branch: values.branch, enlistmentDate: values.enlistmentDate }
        : s.op === "settings"
          ? { op: s.op, rate: values.rate || null }
          : noEntry
            ? { op: "review", ...slot, id, status, reviewDate, memo: values.memo }
            : batch
              ? {
                  op: editingRound ? "reviewEntries" : "entryBatch",
                  reviewId,
                  newReview,
                  occurredAt: slot ? reviewDate || date : values.occurredAt,
                  included,
                  memo: values.memo,
                  expectedRate: rate,
                  items: batchItems,
                  removed: originalRecords
                    .filter((original) => !records.some(({ id }) => id === original.id))
                    .map(({ id, updatedAt }) => ({ id, version: updatedAt.toISOString() })),
                }
              : {
                  ...values,
                  id,
                  edit: !!item,
                  op: s.op,
                  expectedRate: rate,
                  included,
                  reviewId,
                  reviewDate,
                  newReview,
                  ...(slot ? { occurredAt: reviewDate || date } : {}),
                  ...(review
                    ? { year: review.year, month: review.month, round: review.round }
                    : {}),
                }
    try {
      const result = await save(remove ? { op: "delete", target: s.op, id } : raw)
      if (result.error) {
        setError(result.error)
        return
      }
      if (result.warning) onWarning(result.warning)
      change(null)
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
              {editingRound
                ? "심의 내역 편집"
                : review
                  ? roundName(review) + " 심의"
                  : s.op === "serviceProfile"
                    ? "복무 정보 수정"
                    : s.op === "settings"
                      ? "전환 기준"
                      : s.op === "leave"
                        ? item
                          ? "휴가 일정 수정"
                          : "휴가 일정 등록"
                        : item
                          ? "기록 수정"
                          : "기록 추가"}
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
            <div className="fields">
              {s.op === "serviceProfile" && (
                <>
                  <label>
                    군 구분
                    <select name="branch" required defaultValue={data.prefs.branch ?? ""}>
                      <option value="" disabled>
                        군 구분 선택
                      </option>
                      {branches.map((branch) => (
                        <option key={branch} value={branch}>
                          {branch}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    입대일
                    <DateField
                      name="enlistmentDate"
                      required
                      defaultValue={data.prefs.enlistmentDate ?? ""}
                    />
                  </label>
                </>
              )}
              {s.op === "settings" && (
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
              )}
              {s.op === "entry" &&
                (context ? (
                  <>
                    <p className="muted">
                      {context.year}년 {roundName(context)} 상벌심의
                    </p>
                    {s.review && <input type="hidden" name="reviewId" value={s.review.id} />}
                  </>
                ) : (
                  <label>
                    연결할 상벌심의
                    <select
                      key={entry ? entry.id : entryMonth}
                      name="reviewId"
                      defaultValue={entry?.reviewId ?? ""}
                    >
                      <option value="">연결 안 함</option>
                      {entry
                        ? data.rounds
                            .filter((r) => r.status === "done")
                            .map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.year}년 {roundName(r)}
                              </option>
                            ))
                        : monthlySlots.map((round) => (
                            <option
                              key={round.round}
                              value={round.review?.id ?? `new-${round.round}`}
                              disabled={round.review?.status === "none"}
                            >
                              {round.year}년 {roundName(round)}
                              {round.review?.status === "none" ? " (해당 사항 없음)" : ""}
                            </option>
                          ))}
                    </select>
                  </label>
                ))}
              {slot && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!!noEntry}
                    onChange={(e) => setStatus(e.target.checked ? "none" : "done")}
                  />
                  해당 사항 없음
                </label>
              )}
              {s.op === "review" && (
                <>
                  <label>
                    상태
                    <select
                      name="status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      <option value="done">기록 완료</option>
                      <option value="none">해당 사항 없음</option>
                    </select>
                  </label>
                  <label>
                    심의 날짜 (선택)
                    <DateField name="reviewDate" defaultValue={review?.reviewDate || ""} />
                  </label>
                </>
              )}
              {s.op === "entry" && !noEntry && !batch && (
                <>
                  <label>
                    기록 유형
                    <select
                      name="type"
                      value={kind}
                      onChange={(e) => setKind(e.target.value as Entry["type"])}
                    >
                      {Object.entries(batchKinds).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                      {(entry?.type === "annual" || s.type === "annual") && (
                        <option value="annual">연가 지급</option>
                      )}
                      {entry?.type === "adjust" && <option value="adjust">상점 조정</option>}
                      {entry?.type === "initial" && <option value="initial">초기 보유량</option>}
                    </select>
                  </label>
                  {kind === "initial" ? (
                    <div className="grid grid-cols-2 gap-2">
                      {(["points", "annual", "reward", "comfort"] as const).map((k, i) => (
                        <label key={k}>
                          {["상점", "연가", "포상휴가", "위로휴가"][i]}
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
                    <ConversionFields
                      name="amount"
                      days={conversionDays}
                      setDays={setConversionDays}
                      points={balance.points}
                      rate={rate}
                      included={included}
                      limit={included ? undefined : conversionLimit}
                    />
                  ) : (
                    <label>
                      {kind in leaveLabels
                        ? "휴가 일수"
                        : kind === "adjust"
                          ? "조정 상점 (차감 시 음수)"
                          : "점수"}
                      <input
                        className="quantity"
                        key={kind}
                        name="amount"
                        type="number"
                        required
                        min={kind === "adjust" ? undefined : 1}
                        defaultValue={
                          entry && entry.type === kind
                            ? kind === "adjust"
                              ? entry.points
                              : (entry.requestedReward ??
                                Math.abs(
                                  entry.points || entry.annual || entry.reward || entry.comfort,
                                ))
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
                </>
              )}
              {batch && !noEntry && (
                <div className="record-list">
                  {conversionPreviews.map(
                    ({ record, amount, before, conversionRate, alreadyIncluded }, index) => {
                      return (
                        <fieldset key={record.id} className="record-item" disabled={busy}>
                          <legend className="sr-only">{index + 1}번째 내역</legend>
                          <div className="flex items-center gap-2">
                            <select
                              aria-label="기록 유형"
                              value={record.type}
                              onChange={(e) => {
                                const type = e.target.value as RecordDraft["type"]
                                const nextAmount =
                                  record.original?.type === type ? recordAmount(record.original) : 1
                                updateAmount(record.id, String(nextAmount))
                                setRecords((items) =>
                                  items.map((item) =>
                                    item.id === record.id ? { ...item, type } : item,
                                  ),
                                )
                              }}
                            >
                              {Object.entries(batchKinds).map(([value, label]) => (
                                <option key={value} value={value}>
                                  {label}
                                </option>
                              ))}
                              {(record.original?.type === "annual" ||
                                record.original?.type === "adjust") && (
                                <option value={record.original.type}>
                                  {labels[record.original.type]}
                                </option>
                              )}
                            </select>
                            {(editingRound || records.length > 1) && (
                              <button
                                type="button"
                                aria-label={`${index + 1}번째 내역 삭제`}
                                onClick={() =>
                                  setRecords((items) =>
                                    items.filter((item) => item.id !== record.id),
                                  )
                                }
                              >
                                <Trash2 size={18} />
                              </button>
                            )}
                          </div>
                          <label>
                            사유
                            <input
                              name={`${record.id}-title`}
                              maxLength={100}
                              defaultValue={record.original?.title}
                            />
                          </label>
                          {record.type === "convert" ? (
                            <ConversionFields
                              name={`${record.id}-amount`}
                              days={amount}
                              setDays={(value) => updateAmount(record.id, value)}
                              points={before}
                              rate={conversionRate}
                              included={alreadyIncluded}
                            />
                          ) : (
                            <label>
                              {record.type in leaveLabels ? "휴가 일수" : "점수"}
                              <input
                                key={record.type}
                                name={`${record.id}-amount`}
                                type="number"
                                min={record.type === "adjust" ? -1000000 : 1}
                                max={1000000}
                                required
                                value={amount}
                                onChange={(e) => updateAmount(record.id, e.target.value)}
                              />
                            </label>
                          )}
                        </fieldset>
                      )
                    },
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy || records.length >= Math.max(50, originalRecords.length)}
                    onClick={() => setRecords((items) => [...items, newRecord()])}
                  >
                    + 추가
                  </Button>
                </div>
              )}
              {s.op === "entry" && (
                <details>
                  <summary>상세 설정</summary>
                  {slot ? (
                    <label>
                      심의 날짜 (선택)
                      <DateField name="reviewDate" value={occurred ?? ""} onChange={setOccurred} />
                    </label>
                  ) : (
                    <>
                      <label>
                        {editingRound ? "새 내역 발생일" : "발생일"}
                        <DateField
                          required
                          name="occurredAt"
                          value={occurred ?? date}
                          onChange={setOccurred}
                        />
                      </label>
                    </>
                  )}
                  <label>
                    {editingRound ? "새 내역 메모 (선택)" : "메모 (선택)"}
                    <input
                      name="memo"
                      defaultValue={entry?.memo}
                      maxLength={500}
                      placeholder="민감한 정보는 입력하지 마세요"
                    />
                  </label>
                </details>
              )}
              {s.op === "leave" && (
                <>
                  <label>
                    휴가 유형
                    <select name="type" defaultValue={leave?.type}>
                      {Object.entries(leaveLabels).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    상태
                    <select
                      name="status"
                      value={leaveStatus}
                      onChange={(e) => setLeaveStatus(e.target.value)}
                    >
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
                      <DateField
                        required
                        name="startDate"
                        value={start}
                        onChange={(value) => range(value, end < value ? value : end)}
                      />
                    </label>
                    <label>
                      종료일
                      <DateField
                        required
                        min={start}
                        name="endDate"
                        value={end}
                        onChange={(value) => range(start, value)}
                      />
                    </label>
                  </div>
                  {start && end && start <= end && (
                    <small>
                      선택한 기간은 총 {1 + (Date.parse(end) - Date.parse(start)) / 86400000}일
                    </small>
                  )}
                  <label>
                    실제 차감 일수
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
              {eligible && (
                <div>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={included}
                      onChange={(e) => setOverride(e.target.checked)}
                    />
                    {editingRound ? "새 내역은 초기 기록에 이미 반영됨" : "초기 기록에 이미 반영됨"}
                  </label>
                  {included && (
                    <small>내역만 저장하고 잔액과 누적 일수에는 다시 더하지 않아요.</small>
                  )}
                </div>
              )}
              {(s.op === "leave" || s.op === "review") && (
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
            </div>
            <div className="sheet-footer">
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
                <Button
                  disabled={
                    busy ||
                    disabled ||
                    (!noEntry &&
                      batch &&
                      !rate &&
                      records.some(
                        (record) =>
                          record.type === "convert" && record.original?.type !== "convert",
                      ))
                  }
                  className="primary flex-1"
                >
                  {busy
                    ? "저장 중…"
                    : editingRound
                      ? "변경 저장"
                      : batch && !noEntry
                        ? `${records.length}건 저장`
                        : !noEntry && s.op === "entry" && kind === "convert" && !entry
                          ? "전환하기"
                          : "저장하기"}
                </Button>
              </div>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
