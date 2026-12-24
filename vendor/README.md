# Vendored files

DisDump serves these libraries and fonts itself, so a third-party CDN cannot change them. The production site still loads the Cloudflare Web Analytics script from Cloudflare. Each file is an unmodified copy from the npm package named below. `fonts/fonts.css` is ours, adapted from the `wght.css` in the two font packages.

| Package | Licence | Files |
| --- | --- | --- |
| `fflate@0.8.2` | MIT | `umd/index.js` |
| `sql.js@1.12.0` | MIT | `dist/sql-wasm.js`, `dist/sql-wasm.wasm` |
| `@fontsource-variable/inter@5.3.2` | OFL-1.1 | `files/inter-*-wght-normal.woff2` |
| `@fontsource-variable/jetbrains-mono@5.3.1` | OFL-1.1 | `files/jetbrains-mono-*-wght-normal.woff2` |

To update one, run `npm pack <package>@<version>`, copy the same files and its `LICENSE` here, and regenerate the checksums. To check the current files, run `sha256sum -c SHA256SUMS` in this folder.
