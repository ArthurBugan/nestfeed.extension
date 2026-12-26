/**
 * Runs the Tailwind watcher alongside `plasmo dev`.
 * Extra args are forwarded to plasmo (e.g. --target=firefox-mv2).
 */
const css = Bun.spawnSync(["bun", "scripts/css.ts"], { stdio: ["inherit", "inherit", "inherit"] })
if (css.exitCode !== 0) process.exit(css.exitCode ?? 1)

const procs = [
  Bun.spawn(["bun", "scripts/css.ts", "--watch"], { stdio: ["inherit", "inherit", "inherit"] }),
  Bun.spawn(["bunx", "plasmo", "dev", "--verbose", ...process.argv.slice(2)], {
    stdio: ["inherit", "inherit", "inherit"]
  })
]

const stop = () => procs.forEach((p) => p.kill())
process.on("SIGINT", stop)
process.on("SIGTERM", stop)
process.exit(await Promise.race(procs.map((p) => p.exited)))

export {}
