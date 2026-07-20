# MayIAgent

**MayIAgent is an AI collection director for ecommerce and marketing teams.**

Upload a product-performance CSV. MayIAgent turns the reported evidence into a directed 3D launch show: every product receives a role, a campaign angle, and a concrete next action. The finale identifies the collection lead, and the complete direction can be downloaded as a shareable action plan.

Built for the OpenAI Weekly Hackathon with Codex and GPT-5.6.

## What the product does

1. Parses and validates the CSV in the browser.
2. Removes known customer and payment columns, deduplicates rows, and builds product-level and time-period summaries.
3. Saves the privacy-filtered summary and generated direction to local SQLite.
4. Reuses a matching saved GPT direction, or sends the normalized summary to an authenticated local Codex CLI session when the evidence is new.
5. Uses GPT-5.6 to cast each product as a **star**, **traffic magnet**, **hidden gem**, **breakout**, **rescue mission**, or **steady performer**.
6. Presents the direction as an interactive Three.js runway and an evidence-backed Markdown action plan.
7. Uses the linked product page's preview media when it can be fetched safely, with category-specific procedural models as the fallback.
8. Lets the user open a flat interactive world map and search for exact local seller pages; recent product-country searches are reused from SQLite.

The roles are creative framing, but their supporting evidence stays visible. MayIAgent does not predict sales, claim causation, treat uploaded figures as independently verified, or add monetary values across currencies.

## Run locally

Requirements: Node.js 20.9 or newer. An authenticated Codex CLI is optional but enables the full GPT-directed experience.

```bash
npm ci
npm run dev
```

Open <http://localhost:3000>. Choose **Watch the demo collection** or upload a CSV.

No Nix setup, environment file, global SQLite installation, or OpenAI Platform API key is required. For GPT-generated direction, install the Codex CLI and run `codex login` before starting MayIAgent. The server launches an ephemeral, read-only `codex exec` process using the CLI's saved ChatGPT login; personal Codex configuration remains outside this repository.

If Codex is missing, unauthenticated, unavailable, times out, or returns invalid output, the application automatically builds a clearly labeled deterministic direction from the same reported product metrics. The 3D runway, evidence cards, finale, and action-plan export remain usable. Live country-specific seller discovery requires Codex web search and reports an honest unavailable state when that search cannot run.

### Local SQLite history

MayIAgent creates `data/mayiagent.sqlite` on first use. It stores only normalized product summaries, generated collection directions, accepted product links, and structured country-seller search results; raw CSV text, product images, and discarded customer fields are never written to the database. The opening screen lists recent collections so they can be reopened without another upload or GPT run. Re-uploading the same evidence also returns the saved GPT direction immediately.

The cache key is derived from the normalized evidence rather than the filename or import timestamp. Temporary deterministic fallbacks are retained in history but are not treated as permanent GPT cache hits. History is capped at the 50 most recently opened collections, and each entry has a **Forget** action. The database and its support files are local runtime data and are not committed to Git.

## Try the sample

The homepage can load [`public/samples/product-performance-demo.csv`](public/samples/product-performance-demo.csv) directly. It contains six fictional observations across five recognizable example products. Their funnels are intentionally different so the director has contrasting attention, conversion, sales, and trend signals to interpret. Every row is marked `synthetic`; none of the figures came from the named brands, their stores, or a merchant.

For another export, use one row per product and time period. The importer requires:

- `date` in `YYYY-MM-DD` format
- `product_name`
- at least one useful metric, such as `views`, `clicks`, `orders`, `units_sold`, or `gross_sales`

Useful optional fields include `product_id`, `product_url`, `sku`, `category`, `currency`, `platform`, `source`, `impressions`, `add_to_carts`, and `data_status`. Common aliases such as `product_link`, `item_url`, `revenue`, `gmv`, `quantity`, and `product_title` are accepted. Product links must be complete HTTP(S) URLs without embedded credentials. Unknown columns are ignored; known customer, address, email, phone, payment, and order-note columns are discarded.

Limits: 5 MB, 20,000 rows, and 12 products in the visual show. The director accepts a larger normalized collection but selects the top 12 products using an honest available metric. Reported sales are used only for a single-currency collection; otherwise the lineup uses orders, views, clicks, or impressions.

Every 3D product and finale podium row is selectable. Selecting one opens its evidence card with its rank for the uploaded period and CSV source/platform. “Best performer” always means best inside the uploaded collection by the stated metric—not the best product on the live market. The only purchase path in this card is **Explore sellers by country**, where each seller result links to its exact local product page.

Supplied `product_url` links open the public site directly. When that page exposes Open Graph or Twitter preview media, MayIAgent fetches the image through a bounded same-origin preview route so it can appear accurately in the 3D scene without a cross-origin WebGL dependency. Every redirect and DNS result must remain public, HTML and image bodies are size-limited, executable image formats are rejected, and failures fall back to the procedural category model. Images are not written to SQLite.

The supplied `product_url` remains internal evidence for accurate preview media, the exported action plan, and country-market lookup context. It is not presented as a competing purchase button in the runway card.

**Explore sellers by country** opens a flat interactive world map with country boundaries, pan/zoom, and an animated market marker. A country name triggers a separate live search for up to five exact local product pages. Results include the seller type, page-reported availability, observed price when exposed, confidence, shipping note, and direct URL. Only medium/high-confidence public HTTPS product pages survive normalization. Successful results stay in local SQLite for seven days so repeat searches and demos open instantly across server restarts. The original check time and a freshness warning remain visible; no seller is presented as the “best” or “cheapest.” Europe is represented by individual country searches so prices, currencies, and shipping claims remain meaningful.

Press **?** anywhere in the runway to open the keyboard guide. Arrow keys move between products, number keys jump directly to a look, Space controls playback, A or End opens the all-product finale, F toggles the follow camera, M opens the current product's seller map, and E exports the action plan. Shortcuts pause while focus is inside a country input or another editable control.

## How GPT-5.6 is used

The default model is explicit in [`lib/codex-cli.ts`](lib/codex-cli.ts): `gpt-5.6-sol`, with an optional `MAYI_CODEX_MODEL` override.

GPT-5.6 receives the product-level summary, deterministic signals, and per-period metrics. It writes the collection title, thesis, product roles, campaign angles, actions, and finale. Output must pass the committed JSON Schema in [`schemas/collection-direction.schema.json`](schemas/collection-direction.schema.json). Product IDs are preserved, missing products fall back to deterministic direction, and model copy is length-bounded before it reaches the UI.

Country seller discovery is a separate, user-triggered Codex live-web request constrained by [`schemas/product-market.schema.json`](schemas/product-market.schema.json). It cannot purchase, submit a form, rank sellers, or turn an uncertain/search-result URL into a link.

If Codex is unavailable, unauthenticated, times out, or returns invalid structured output, MayIAgent keeps working with a clearly labeled `deterministic-fallback`. The fallback is computed from the same reported evidence.

## How we used Codex

Codex was the primary build environment for the rewrite: product framing, CSV privacy and aggregation logic, structured GPT integration, deterministic fallback, action-plan generation, the React/Three.js experience, tests, and local verification. The product itself also uses the authenticated Codex CLI at runtime so the demo does not depend on an API key.

## Architecture

```text
CSV file
  └─ browser parser + privacy filter + deduplication
       ├─ latest summary in localStorage
       └─ POST /api/director
            ├─ local SQLite history/cache
            └─ new evidence → deterministic signals + Codex CLI + JSON Schema
                  └─ collection direction
                       ├─ interactive 3D launch show
                       └─ downloadable Markdown action plan
```

Routes:

- `/` — the complete MayIAgent experience
- `/runway` — permanent compatibility redirect to `/`
- `/api/director` — accepts a normalized product summary and returns structured direction
- `/api/collections` — lists recent collections from local SQLite
- `/api/collections/:id` — reopens or forgets one saved collection
- `/api/products/resolve` — performs or reuses a safe live product-page lookup
- `/api/products/media` — safely extracts and proxies preview media from a linked product page
- `/api/products/markets` — performs or reuses a country-specific seller-page search

There is no audit console, website crawler, shop score, or external-store testing route.

Important directories:

- `app/` — Next.js page and collection-director API
- `components/` — the interactive 3D runway, product-media presentation, procedural fallbacks, and flat country map
- `lib/import/` — browser-safe CSV validation, privacy filtering, deduplication, and aggregation
- `lib/director/` — deterministic signals, GPT direction, types, and action plan
- `lib/history/` — content fingerprinting and local SQLite collection history
- `lib/products/` — product-page resolution, media extraction, country discovery, and public-URL safety rules
- `lib/runway/` — lineup, funnel, ranking, and formatting logic
- `schemas/` — structured model-output contract
- `tests/` — importer, direction, brief, and runway tests
- `public/samples/` — synthetic demo fixture

## Verification

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

For the optional visual smoke test, install Playwright Chromium, start the application, then run the script:

```bash
npx playwright install chromium
node scripts/runway-smoke.mjs
```

The generated screenshots are written to the ignored local directory `research/video`. Set `SMOKE_OUTPUT_DIR` when you want another capture directory.

## Known limits

- Codex CLI mode is intended for a trusted local demo. Do not expose a server authenticated as your ChatGPT account to untrusted users.
- SQLite persistence is local to the machine running Next.js; ephemeral hosting filesystems will not preserve it.
- Uploaded figures are merchant-reported or synthetic, not independently verified.
- The importer is for aggregate product metrics, not customer- or order-level exports.
- Direction describes the supplied period; it is not a forecast or attribution model.
- Linked-page media is a two-dimensional product preview in a 3D presentation, not an exact digital twin. Brand/CDN blocking or missing metadata causes a procedural fallback.
- Country search finds likely exact pages; it does not verify seller identity, authorization, stock, price, shipping, warranty, or authenticity and never chooses a “best seller.”
- Product imagery remains owned by its source. A production deployment should review each brand's media terms and use approved assets rather than relying on runtime page metadata.

## License

MIT — see [LICENSE](LICENSE).
