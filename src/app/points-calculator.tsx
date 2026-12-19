"use client"

import * as Dialog from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { useState } from "react"

type Estimate = { earned: string; spent: string }

const emptyEstimate: Estimate = { earned: "", spent: "" }
const maxEstimate = 1_000_000

function isPointInput(value: unknown): value is string {
  return typeof value === "string" && /^\d*$/.test(value) && Number(value) <= maxEstimate
}

function readEstimate(key: string): Estimate {
  try {
    const stored = sessionStorage.getItem(key)
    if (stored) {
      const value = JSON.parse(stored)
      if (isPointInput(value?.earned) && isPointInput(value?.spent)) {
        return { earned: value.earned, spent: value.spent }
      }
    }
  } catch {
    // The calculator still works when browser storage is unavailable.
  }
  return emptyEstimate
}

export function PointsCalculator({
  userId,
  points,
  remainingDays,
  theme,
  close,
}: {
  userId: string
  points: number
  remainingDays: number | null
  theme: string
  close: () => void
}) {
  const storageKey = `milog:points-estimate:${userId}`
  const [estimate, setEstimate] = useState(() => readEstimate(storageKey))
  const projected = points + Number(estimate.earned) - Number(estimate.spent)

  function update(field: keyof Estimate, value: string) {
    if (!isPointInput(value)) return
    const next = { ...estimate, [field]: value }
    setEstimate(next)
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // Keep the current estimate usable without browser storage.
    }
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className={`sheet ${theme}`}>
          <div className="flex items-center justify-between">
            <Dialog.Title>상점 계산기</Dialog.Title>
            <Dialog.Close aria-label="닫기">
              <X size={20} />
            </Dialog.Close>
          </div>
          <section className="fields">
            <Dialog.Description className="muted">
              남은 기간에 더 얻거나 사용할 상점을 입력해 보세요.
            </Dialog.Description>
            <dl className="calculator-summary">
              <div className="between">
                <dt>현재 상점</dt>
                <dd>{points.toLocaleString("ko-KR")}점</dd>
              </div>
              <div className="between">
                <dt>남은 복무일</dt>
                <dd>
                  {remainingDays === null ? "복무 정보 미설정" : `${Math.max(0, remainingDays)}일`}
                </dd>
              </div>
            </dl>
            <label>
              남은 기간 예상 획득 (점)
              <input
                inputMode="numeric"
                value={estimate.earned}
                placeholder="0"
                onChange={(event) => update("earned", event.target.value)}
              />
            </label>
            <label>
              남은 기간 예상 사용 (점)
              <input
                inputMode="numeric"
                value={estimate.spent}
                placeholder="0"
                onChange={(event) => update("spent", event.target.value)}
              />
            </label>
            <div className="between calculator-result">
              <strong>전역 시 예상 잔액</strong>
              <output>{projected.toLocaleString("ko-KR")}점</output>
            </div>
          </section>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
