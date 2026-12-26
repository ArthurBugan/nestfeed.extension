/**
 * Tailwind is compiled ahead of time by `bun run css` (see scripts/css.ts),
 * because Plasmo's bundled Parcel cannot load @tailwindcss/postcss.
 * PostCSS only converts rem → px (16px = 1rem, the website's scale) so
 * sizes never depend on a host page's root font-size (YouTube uses 10px).
 * Content-script UI additionally pins its scale on :host (see
 * src/components/content/lib/shadow-style.ts).
 *
 * @type {import('postcss').ProcessOptions}
 */
module.exports = {
  plugins: {
    "@thedutchcoder/postcss-rem-to-px": {
      baseValue: 16
    }
  }
}
