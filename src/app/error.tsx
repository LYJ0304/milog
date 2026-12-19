"use client"
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="empty">
      데이터를 불러오지 못했습니다. <button onClick={reset}>다시 시도</button>
    </main>
  )
}
