/**
 * Compiles src/styles/globals.css (Tailwind v4 source) into src/style.css,
 * the file imported by the extension pages and content scripts.
 *
 *   bun scripts/css.ts           one-off build
 *   bun scripts/css.ts --watch   rebuild on change
 */
const args = [
  "tailwindcss",
  "-i",
  "src/styles/globals.css",
  "-o",
  "src/style.css",
  ...(process.argv.includes("--watch") ? ["--watch"] : [])
]

const proc = Bun.spawn(["bunx", "--bun", ...args], {
  stdio: ["inherit", "inherit", "inherit"]
})
process.exit(await proc.exited)

export {}
