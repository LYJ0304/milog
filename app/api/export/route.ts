import { current } from "@/lib/auth"
import { read } from "@/lib/ledger"
export async function GET() {
  const id = await current()
  if (!id) return new Response(null, { status: 401 })
  return Response.json(await read(id), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": 'attachment; filename="milog.json"',
    },
  })
}
