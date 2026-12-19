import "pretendard/dist/web/variable/pretendardvariable.css"
import "./globals.css"
export const metadata = {
  title: "milog · 나의 복무 기록",
  description: "상벌심의와 휴가를 한곳에서 관리하세요.",
}
export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" }
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  )
}
