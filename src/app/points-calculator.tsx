"use client"

import * as Dialog from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { useRef, useState, type FormEvent } from "react"

type Item = { id: string; reason: string; points: number }

const maxPoints = 1_000_000
const maxReasonLength = 60

function isItem(value: unknown): value is Item {
  if (!value || typeof value !== "object") return false
  const item = value as Partial<Item>
  return (
    typeof item.id === "string" &&
    typeof item.reason === "string" &&
    !!item.reason.trim() &&
    item.reason.length <= maxReasonLength &&
    typeof item.points === "number" &&
    Number.isInteger(item.points) &&
    item.points > 0 &&
    item.points <= maxPoints
  )
}

function readItems(key: string): Item[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? "[]")
    if (Array.isArray(value)) return value.filter(isItem)
  } catch {
    // The calculator also works when browser storage is unavailable.
  }
  return []
}

export function PointsCalculator({
  userId,
  theme,
  close,
}: {
  userId: string
  theme: string
  close: () => void
}) {
  const storageKey = `milog:points-calculator-items:${userId}`
  const [items, setItems] = useState(() => readItems(storageKey))
  const reasonInput = useRef<HTMLInputElement>(null)
  const total = items.reduce((sum, item) => sum + item.points, 0)

  function update(next: Item[]) {
    setItems(next)
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // Keep the current list usable without browser storage.
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const reason = reasonInput.current
    if (!reason) return
    const text = reason.value.trim()
    if (!text) {
      reason.value = ""
      reason.reportValidity()
      return
    }
    const points = form.elements.namedItem("points")
    if (!(points instanceof HTMLInputElement) || !points.checkValidity()) return
    update([...items, { id: crypto.randomUUID(), reason: text, points: points.valueAsNumber }])
    form.reset()
    reason.focus()
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className={`sheet calculator ${theme}`}>
          <div className="between">
            <Dialog.Title>상점 계산기</Dialog.Title>
            <Dialog.Close aria-label="닫기">
              <X size={20} />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            받은 사유와 점수를 추가해 상점 합계를 계산합니다.
          </Dialog.Description>
          <section className="calculator-total">
            <p>상점 합계</p>
            <output aria-live="polite">
              <strong>{total.toLocaleString("ko-KR")}</strong>점
            </output>
          </section>
          <ul className="calculator-items" aria-label="추가한 항목">
            {items.length === 0 && <li className="muted">추가한 항목이 없어요.</li>}
            {items.map((item) => (
              <li key={item.id}>
                <span>{item.reason}</span>
                <b>+{item.points.toLocaleString("ko-KR")}점</b>
                <button
                  type="button"
                  className="muted"
                  aria-label={`${item.reason} 삭제`}
                  onClick={() => {
                    update(items.filter((row) => row.id !== item.id))
                    reasonInput.current?.focus()
                  }}
                >
                  삭제
                </button>
              </li>
            ))}
          </ul>
          <form className="calculator-form" onSubmit={add}>
            <label>
              받은 사유
              <input
                ref={reasonInput}
                name="reason"
                required
                maxLength={maxReasonLength}
                placeholder="예: 체력 검정"
              />
            </label>
            <label>
              점수
              <input
                name="points"
                required
                type="number"
                inputMode="numeric"
                min={1}
                max={maxPoints}
                placeholder="0"
              />
            </label>
            <button className="primary">추가</button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
