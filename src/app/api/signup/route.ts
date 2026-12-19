import { current } from "@/lib/auth"
import { register } from "@/lib/register"

// Limit bcrypt work per app process, including duplicate registrations.
let attempts: number[] = []

export async function POST(request: Request) {
  const origin = request.headers.get("origin")
  if (!origin || origin !== new URL(process.env.NEXTAUTH_URL || request.url).origin) {
    return Response.json({ error: "가입 요청 주소를 확인해 주세요." }, { status: 403 })
  }
  if (request.headers.get("content-type") !== "application/json") {
    return Response.json({ error: "잘못된 요청 형식입니다." }, { status: 415 })
  }
  if (await current()) {
    return Response.json({ error: "로그아웃 후 가입해 주세요." }, { status: 403 })
  }
  const now = Date.now()
  attempts = attempts.filter((time) => now - time < 60_000)
  if (attempts.length >= 20) {
    return Response.json(
      { error: "가입 요청이 많아요. 잠시 후 다시 시도해 주세요." },
      { status: 429 },
    )
  }
  attempts.push(now)
  const input = await request.json().catch(() => null)
  if (!input) return Response.json({ error: "가입 정보를 확인해 주세요." }, { status: 400 })
  try {
    const error = await register(input)
    if (error) return Response.json({ error }, { status: 400 })
    return new Response(null, { status: 201 })
  } catch {
    return Response.json(
      { error: "가입하지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    )
  }
}
