# Meshsmith

Turn a photo into a mesh gradient. Everything runs in the browser: the photo is never uploaded, and there is no backend beyond the access gate.

Live: https://meshsmith.pages.dev

## What it does

1. Take a photo by drop, paste (Ctrl/Cmd+V) or file picker. Colours are read on the device.
2. Colour points appear over the photo, one per colour. Drag them, or use the arrow keys, to place where each colour pulls from. Add and remove points with the buttons under the photo.
3. Pick a Gradient style: Sharp Bezier (default), Soft Bezier, Mesh Static, Mesh Grid, Simple.
4. Pick a Warp Shape: Simplex Noise, Circular, Value Noise, Worley Noise, FBM Noise, Voronoi Noise, Domain Warping, Waves, Smooth Noise, Oval, Rows (default), Columns, Flat, Gravity.
5. Set the canvas W and H, then tune Warp (0 to 1.5, step 0.01, default 0.40), Warp Size (0 to 3, step 0.01, default 1.00) and Noise (0 to 0.15, step 0.001, default 0.080).
6. Edit the palette: 1 to 10 colours, hex field per row, drag handle to reorder (Alt+Arrow also reorders), remove on any row but the first. Four preset palettes are built in and one is picked at random on load.
7. Download. The Export settings dialog takes Width and Height (1 to 10000), an Export Scale of 1x, 2x, 3x or 4x, and saves a PNG named image-mesh-gradient.png.

Light, dark and system themes. At 768px wide and under it switches to a phone layout with 376 x 812 defaults.

## Running it

    npm install
    npx wrangler pages dev public --compatibility-date=2026-12-01

That serves the static files and runs the gate function locally. Without the env vars set the gate accepts the dev fallback only, so set them for anything real.

## Deploying

Cloudflare Pages, project `meshsmith`. Static files in `public/`, one Pages Function in `functions/`.

    npx wrangler pages deploy public --project-name meshsmith

It is a Pages project, not a static build. There is no build command and no output directory: `public/` is
published as it stands and `functions/` is compiled into the site's worker. That matters for the gate. A plain
static host would serve `public/` and ignore `functions/`, which would leave the tool open to anyone with the
link, so the gate only works where Pages Functions run - Pages itself, or `wrangler pages dev` locally.

Three environment variables must be set on the project (Production and Preview):

- `OWNER_CODE` - the owner's access code
- `DEMO_CODE` - the second access code, for showing the tool to someone
- `GATE_SECRET` - any long random string, used to sign the gate cookie

No secret is in this repo. `GATE_SECRET` falls back to a placeholder string in local dev only; a real deployment must set it.

## The gate

`functions/_middleware.js`. Every request to the site passes through it before anything is served.

- No cookie: a six-box code page is returned with status 401. No app HTML is served, and `app.js` is refused too, so the tool cannot be reached by guessing a file path.
- The code is checked on the server against `OWNER_CODE` and `DEMO_CODE`. Neither code is in the client bundle.
- Correct code: sets an HMAC-SHA256 signed cookie, `ms_gate`, valid 30 days, HttpOnly, Secure, SameSite=Lax. The signature is checked on every later request, so an edited cookie is refused.
- Wrong code: an `ms_try` counter cookie increments. After 8 wrong tries the browser gets a 429 and stays locked even if the right code is typed. A per-IP in-memory counter runs as a second layer.

## What it does not do

- No server-side rendering, storage, accounts or analytics. Nothing about the photo or the palette leaves the browser.
- The 14 warp shapes and 5 gradient styles are our own implementation. They match photogradient.com in name and visible character; they are not their shader maths, so the same shape name will not be pixel-identical to theirs.
- No Figma plugin. The link on the page points to Photo Gradient, Daniel Destefanis's free plugin (https://www.figma.com/community/plugin/1438020299097238961/photo-gradient), which does the same job; Meshsmith's PNG can be placed into a frame. It is his, not ours.
- Export fields accept up to 10000 px, but the actual render is capped at 8192 px a side because of browser canvas limits. The dialog says so when it caps.
- No SVG, JPEG or WebP export, only PNG.
- The colour swatch opens the browser's own colour input rather than a custom picker.
- No undo, and no saved palettes between visits.
