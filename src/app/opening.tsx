"use client"
import * as Dialog from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { annualCapacity, armyAnnualLimit, branches, koreanDate, openingOf } from "@/lib/model"
import type { Data } from "@/lib/ledger"
import { DateField } from "./date-field"
import { save } from "./actions"

export function OpeningDialog({
  data,
  date,
  close,
}: {
  data: Data
  date: string
  close: () => void
}) {
  const title = useRef<HTMLHeadingElement>(null)
  const { prefs, entries } = data
  const opening = openingOf(entries)
  const [branch, setBranch] = useState<string | null>(prefs.branch)
  const maxAnnual = annualCapacity(branch, entries, opening)
  const annual = opening?.annual ?? (maxAnnual === armyAnnualLimit ? armyAnnualLimit : 0)
  const first = !prefs.onboardingCompletedAt && !prefs.onboardingSkippedAt
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [baseline, setBaseline] = useState(opening?.occurredAt ?? date)
  async function submit(form?: FormData) {
    if (busy) return
    if (!form && !first) return close()
    setBusy(true)
    try {
      const result = await save(
        form
          ? {
              ...Object.fromEntries(form),
              op: "opening",
              comfort: form.get("comfort") || undefined,
              id: opening?.id ?? null,
            }
          : { op: "skip" },
      )
      if (result.error) setError(result.error)
      else close()
    } catch {
      setError("연결을 확인하고 다시 시도해 주세요.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) void submit()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className={"sheet opening " + prefs.theme}
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            title.current?.focus()
          }}
        >
          <div className="between">
            <Dialog.Title ref={title} tabIndex={-1}>
              {first ? "지금까지의 기록을 알려주세요" : "초기 기록"}
            </Dialog.Title>
            <Dialog.Close aria-label="닫기" disabled={busy}>
              <X />
            </Dialog.Close>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void submit(new FormData(e.currentTarget))
            }}
          >
            <div className="fields">
              <Dialog.Description className="muted">
                {entries.length && !opening
                  ? "이미 등록한 내역은 빼고 입력해 주세요."
                  : "상벌심의 날짜와 사용 내역은 나중에 추가할 수 있어요."}
              </Dialog.Description>
              {!prefs.branch && (
                <label>
                  군 구분
                  <select
                    name="branch"
                    required
                    value={branch ?? ""}
                    onChange={(e) => setBranch(e.target.value)}
                  >
                    <option disabled value="">
                      선택해 주세요
                    </option>
                    {branches.map((b) => (
                      <option key={b}>{b}</option>
                    ))}
                  </select>
                </label>
              )}
              {(
                [
                  ["points", "보유 상점", opening?.points],
                  ["annual", "남은 연가", annual],
                  ["reward", "남은 포상휴가", opening?.reward],
                  ["used", "사용한 포상휴가", opening?.initialUsed],
                ] as const
              ).map(([key, label, value]) => (
                <label key={key} className="opening-value">
                  <strong className="font-medium">
                    {label}
                    {key === "annual" && branch === "육군" && (
                      <small className="block">육군 총 {armyAnnualLimit}일</small>
                    )}
                  </strong>
                  <span>
                    <input
                      key={key === "annual" ? branch : key}
                      name={key}
                      max={key === "annual" ? maxAnnual : undefined}
                      required
                      type="number"
                      min="0"
                      inputMode="numeric"
                      onFocus={(e) => e.target.select()}
                      defaultValue={value ?? 0}
                    />
                    {key === "points" ? "점" : "일"}
                  </span>
                </label>
              ))}
              <details>
                <summary>추가 입력 · 기준일 {baseline && koreanDate(baseline)}</summary>
                <label>
                  남은 위로휴가 (일)
                  <input
                    type="number"
                    min="0"
                    max="1000000"
                    inputMode="numeric"
                    name="comfort"
                    defaultValue={opening?.comfort ?? 0}
                  />
                </label>
                <label>
                  기준일
                  <DateField name="occurredAt" value={baseline} onChange={setBaseline} required />
                </label>
              </details>
            </div>
            <div className="sheet-footer">
              {error && <p role="alert">{error}</p>}
              <Button disabled={busy} className="primary w-full">
                {first ? "시작하기" : "저장하기"}
              </Button>
              {first && (
                <button
                  type="button"
                  className="muted w-full"
                  disabled={busy}
                  onClick={() => submit()}
                >
                  나중에 입력하기
                </button>
              )}
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
