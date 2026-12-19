import { it } from "vitest"

it("checks CI failure propagation", () => {
  throw new Error("Intentional CI failure probe")
})
