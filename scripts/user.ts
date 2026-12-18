import "dotenv/config"
import { hash } from "bcryptjs"
import { z } from "zod"
import { db, client } from "../lib/db"
import { users, settings } from "../lib/schema"
async function create() {
  const username = z
    .string()
    .regex(/^[\w.-]{3,40}$/)
    .parse(process.argv[2])
  let input = ""
  for await (const chunk of process.stdin) input += chunk
  const password = input.trimEnd()
  if (password.length < 12 || Buffer.byteLength(password) > 72)
    throw Error("비밀번호는 12자 이상, 72바이트 이하로 입력하세요.")
  const passwordHash = await hash(password, 12)
  await db.transaction(async (tx) => {
    const [u] = await tx.insert(users).values({ username, passwordHash }).returning()
    await tx.insert(settings).values({ userId: u.id })
  })
  console.log("계정을 생성했습니다.")
}
create().finally(() => client.end())
