const config = {
  output: process.env.STANDALONE === "1" ? ("standalone" as const) : undefined,
  devIndicators: false,
  experimental: { cpus: 2 },
}
export default config
