# Contributing to Meshsmith

Meshsmith is a single-owner project. The owner merges; everyone else works on a
branch and opens a pull request.

## Branches

- `main` is production. `meshsmith.pages.dev` is deployed from it.
- Work on a topic branch: `gradient/worley-defaults`, `gate/lockout-tuning`.

## Before you open a pull request

```bash
npm ci
node --check public/app.js
node --check functions/_middleware.js
npx wrangler pages dev public --compatibility-date=2026-12-01
```

The first three are what the `check` workflow runs. The fourth serves the site
and the gate locally so you can walk through the change; without the gate env
vars set, only the development fallback code is accepted.

## Rules that matter here

- **The photo never leaves the browser.** Colour extraction, warping and export
  all run on the device. A feature that uploads an image is a different product.
- **The gate is server-side.** `functions/_middleware.js` decides whether page
  files are served; a client-side check alone is not a gate.
- **No build step.** `public/` is served as written. Keep it readable and keep
  the file list small.
- **Themes.** Light, dark and system, one toggle, system by default, and the
  phone layout at 768px and under has to keep working.
- **Licence is GPL-3.0.** Contributions come in under it.

## Commits

Imperative subject, short. The body says why.
