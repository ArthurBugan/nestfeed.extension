/**
 * Tailwind is compiled ahead of time by `bun run css` (see scripts/css.ts),
 * because Plasmo's bundled Parcel cannot load @tailwindcss/postcss.
 * PostCSS only converts rem → px so content-script UI is not affected by
 * the host page's root font-size (YouTube uses 10px).
 *
 * @type {import('postcss').ProcessOptions}
 */
module.exports = {
  plugins: {
    "@thedutchcoder/postcss-rem-to-px": {
      baseValue: 12
    }
  }
}
