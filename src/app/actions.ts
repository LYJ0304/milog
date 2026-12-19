"use server"
import { current } from "@/lib/auth"
import { Rule, write } from "@/lib/ledger"
import { revalidatePath } from "next/cache"
export async function save(raw: unknown): Promise<{ error?: string; warning?: string }> {
  const id = await current()
  if (!id) return { error: "다시 로그인해 주세요." }
  try {
    const warning = await write(id, raw)
    revalidatePath("/")
    return { warning }
  } catch (e) {
    return {
      error: e instanceof Rule ? e.message : "저장하지 못했습니다. 입력값과 연결을 확인해 주세요.",
    }
  }
}
