import { CalendarDays } from "lucide-react"
import { useState } from "react"
import { koreanDate } from "@/lib/model"

// Keep the native picker and keyboard controls, with a consistent Korean resting label.
export function DateField({
  name,
  value,
  onChange,
  defaultValue,
  min,
  required,
}: {
  name: string
  value?: string
  onChange?: (date: string) => void
  defaultValue?: string
  min?: string
  required?: boolean
}) {
  const [local, setLocal] = useState(defaultValue ?? "")
  const date = value ?? local
  return (
    <span className="date-field">
      <span aria-hidden="true">
        {date ? koreanDate(date) : "날짜 선택"}
        <CalendarDays size={16} />
      </span>
      <input
        type="date"
        lang="ko"
        name={name}
        required={required}
        min={min}
        value={date}
        onClick={(event) => {
          if (event.detail && event.currentTarget.showPicker) event.currentTarget.showPicker()
        }}
        onChange={(e) => {
          setLocal(e.target.value)
          onChange?.(e.target.value)
        }}
      />
    </span>
  )
}
