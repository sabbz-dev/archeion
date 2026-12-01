# Fonts

The default theme's fonts, embedded in the page as data URIs by `archeion build`
(`src/build.ts`), so the page needs no network. A `theme.json` that names its own
`fontSans` or `fontMono` leaves the matching file out of the page.

| File | Family | Weights |
| --- | --- | --- |
| `Geist-Variable.woff2` | Geist | 100 to 900, variable |
| `GeistMono-Variable.woff2` | Geist Mono | 100 to 900, variable |

- **Source:** the `geist` npm package, version **1.9.2** (`dist/fonts/geist-sans/Geist-Variable.woff2`
  and `dist/fonts/geist-mono/GeistMono-Variable.woff2`), by Vercel with basement.studio.
- **Licence:** SIL Open Font License 1.1, in `LICENSE.txt` beside them. The licence allows
  bundling the fonts with software as long as the licence travels with them.
- **Not a dependency:** the files were copied once; nothing fetches them at build or run time.
  To update them, copy the same two files from a newer `geist` release and change the version above.
