import { current } from "@/lib/auth"
import { read } from "@/lib/ledger"
import { today } from "@/lib/model"
import { Login, Dashboard } from "./dashboard"
export default async function Page() {
  const id = await current()
  return id ? <Dashboard data={await read(id)} date={today()} /> : <Login />
}
