import { hash } from "bcryptjs"
import { z } from "zod"
import { db } from "./db"
import { branches } from "./model"
import { settings, users } from "./schema"

const registration = z.object({
  name: z
    .string("이름을 입력해 주세요.")
    .trim()
    .min(1, "이름을 입력해 주세요.")
    .max(50, "이름은 50자 이하로 입력해 주세요."),
  username: z
    .string()
    .regex(/^[\w.-]{3,40}$/, "아이디는 영문, 숫자, 밑줄, 마침표, 하이픈으로 3~40자 입력해 주세요."),
  password: z
    .string()
    .min(8, "비밀번호는 8자 이상 입력해 주세요.")
    .max(72, "비밀번호는 72바이트까지 입력할 수 있어요.")
    .refine((value) => Buffer.byteLength(value) <= 72, "비밀번호는 72바이트까지 입력할 수 있어요."),
  branch: z.enum(branches, { error: "군 구분을 선택해 주세요." }),
  enlistmentDate: z.iso
    .date("입대일을 확인해 주세요.")
    .refine((value) => !value.startsWith("0000"), "입대일을 확인해 주세요."),
})

export async function register(raw: unknown) {
  const parsed = registration.safeParse(raw)
  if (!parsed.success) return parsed.error.issues[0].message
  const { name, username, password, branch, enlistmentDate } = parsed.data
  const passwordHash = await hash(password, 12)
  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ name, username, passwordHash })
      .onConflictDoNothing({ target: users.username })
      .returning({ id: users.id })
    if (!user) return "이미 사용 중인 아이디예요."
    await tx.insert(settings).values({ userId: user.id, branch, enlistmentDate })
    return ""
  })
}
