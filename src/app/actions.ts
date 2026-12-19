"use server"
import { current } from "@/lib/auth"
import { Rule, write } from "@/lib/ledger"
import { revalidatePath } from "next/cache"
export async function save(raw: unknown) {
  const id = await current()
  if (!id) return "다시 로그인해 주세요."
  try {
    await write(id, raw)
  } catch (e) {
    return e instanceof Rule ? e.message : "저장하지 못했습니다. 입력값과 연결을 확인해 주세요."
  }
  revalidatePath("/")
  return ""
}
