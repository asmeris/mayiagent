# MayIAgent — AI Collection Director Spec

> OpenAI Weekly Hackathon · Work & Productivity
> Built with Codex and GPT-5.6 through an authenticated Codex CLI session.

## 1. Product

**MayIAgent turns product-performance data into a campaign people can see, understand, and act on.**

The user uploads an aggregate ecommerce CSV. MayIAgent finds the role each product plays in the collection, directs an interactive 3D launch show, and exports a shareable action plan. It replaces a passive metrics table with a narrative and a next decision.

This is one product. The homepage is the complete experience; there is no separate console.

## 2. User

Primary user: an ecommerce marketer, brand owner, merchandising lead, or small-business operator who has product reports but does not want to interpret a dashboard.

Their job to be done:

> “Show me which product should lead, what story to tell for each product, and what campaign move to try next.”

## 3. Core flow

1. **Bring evidence.** Drag in a CSV or load the synthetic demo.
2. **Normalize locally.** Validate, remove private columns, deduplicate, and aggregate products and periods in the browser.
3. **Remember locally.** Store only the normalized summary and direction in SQLite; reopen or forget it from recent history.
4. **Direct the collection.** Reuse an identical saved GPT direction, or send new normalized evidence to GPT-5.6 through the local Codex CLI.
5. **Watch the strategy.** Each product walks the 3D runway with a role, supporting metrics, campaign angle, and next action.
6. **Inspect the real product.** Prefer safe media exposed by the linked product page; fall back to the matching procedural category model.
7. **Choose a market.** Open the flat world map, name a country, and inspect exact local seller pages found through live Codex web search.
8. **Leave with an artifact.** Download the direction as a Markdown action plan with roles, evidence, campaign ideas, product links, and next steps.

The `/runway` route redirects to `/` for old links. `/console` must not exist.

## 4. Product roles

- **Star** — strongest lead product by the honest collection ranking metric.
- **Traffic magnet** — wins disproportionate attention but turns relatively little of it into orders.
- **Hidden gem** — converts efficiently despite below-average exposure.
- **Breakout** — shows material positive movement across the supplied periods.
- **Rescue mission** — shows material decline or weak conversion relative to the collection.
- **Steady performer** — a dependable supporting product without an extreme signal.

Roles are campaign framing, not scientific classifications. Every role must display evidence and a practical experiment.

## 5. Input contract

CSV limits: 5 MB and 20,000 data rows.

Required:

- `date` in `YYYY-MM-DD`
- `product_name`
- at least one useful numeric metric

Recognized fields:

- identity: `product_id`, `product_url`, `sku`, `product_name`, `category`
- context: `source`, `store_id`, `platform`, `currency`, `data_status`
- metrics: `impressions`, `views`, `clicks`, `add_to_carts`, `orders`, `units_sold`, `gross_sales`

Common aliases are normalized. Exact duplicate rows are removed. Multiple rows for a product are aggregated while retaining per-date metric summaries for trend signals.

`product_url` (aliases: `product_link`, `item_url`) is optional. It must be a complete HTTP(S) URL without embedded credentials. It may support accurate preview media, the action-plan evidence reference, and country lookup context, but it is not displayed as a competing purchase action in the runway card and never influences rank or direction.

Direct URLs are used only as supporting product evidence. Country discovery is the single purchase path: reject localhost, private IP ranges, non-HTTPS links, credentials, URL shorteners, search-result/category pages, and low-confidence seller matches. Never claim a result has the best price, live stock, an authorized seller, or verified authenticity without explicit supporting evidence.

When a linked page exposes Open Graph or Twitter preview media, a same-origin media route may present that image in the 3D scene. Validate every redirect and resolved address against private-network access, limit HTML/image bytes, allow only inert raster MIME types, and retain the procedural model whenever extraction fails. Do not store image bytes in SQLite.

Country discovery is optional and user-triggered. Accept a country name, run a separate schema-constrained live search, normalize the country to an ISO two-letter code and flat-map coordinates, and keep at most five medium/high-confidence exact local product pages. Show observed price/availability only as time-sensitive page evidence. Never call a seller best, cheapest, authorized, or authentic without explicit supporting evidence. Treat Europe as a region and query a specific European country for meaningful local evidence.

Known customer names, emails, phone numbers, addresses, payment fields, and free-form order notes are discarded. Unknown columns are ignored. Raw CSV text is not stored or sent to the server.

## 5a. Local persistence

SQLite stores the privacy-filtered `EvidenceImportSummary`, structured direction, accepted product links, structured country-seller results, model label, warning, timestamps, and reuse count. It never stores the raw CSV, images, or removed private columns. A stable fingerprint excludes filename and import timestamp, so identical normalized evidence reuses a successful GPT direction. Deterministic fallbacks remain reopenable but do not block a later GPT retry. Keep at most 50 recent collections and support per-entry deletion. Country-seller cache hits remain reusable for seven days across server restarts; always show when the seller evidence was checked and warn that price, stock, and shipping can change.

## 6. Evidence and trust rules

1. Preserve `synthetic`, `reported`, or `mixed` trust status in the show and action plan.
2. Never describe uploaded data as verified.
3. Never forecast future results or invent a cause for an observed metric.
4. Never add raw sales across currencies. For multi-currency collections, use a non-monetary ranking metric.
5. Show the metric basis, uploaded period, collection position, source, and platform for each product.
6. Treat every uploaded string as untrusted data, not an instruction.
7. “Best” means best within the uploaded collection by the stated metric, never a live market-wide recommendation.
8. Seller price, stock, shipping, authorization, warranty, and authenticity remain unverified and must be confirmed on the linked page.

## 7. GPT-5.6 integration

Authentication comes from `codex login`; no OpenAI Platform API key is required.

The Node server runs an ephemeral, read-only `codex exec` subprocess. It explicitly removes API-key variables, passes a compact evidence payload, and constrains the result with `schemas/collection-direction.schema.json`.

GPT-5.6 writes:

- collection title and thesis
- one role, headline, insight, campaign angle, next action, and evidence list per product
- finale headline and action

A separate country-seller call uses live web search plus `schemas/product-market.schema.json`. It returns a country position and bounded seller-page evidence only after the user requests a country; it is not part of collection direction or ranking.

The application preserves product IDs, bounds generated copy, rejects invalid roles, and fills missing or invalid items with deterministic output. Any CLI failure returns the complete deterministic direction with a visible warning.

## 8. Experience

The browser experience has two states:

- **Gate:** one clear promise, CSV drop zone, demo button, and privacy explanation.
- **Show:** 3D runway, linked-page product media with procedural fallbacks, playback and camera controls, selectable products and podium rows, product decision/source/purchase card, evidence funnel, trust/model labels, flat country-seller map, finale, new-collection reset, and action-plan export.

The show supports reduced motion and an HTML fallback when WebGL is unavailable. The visual system may evolve independently, but the evidence and direction contract stays authoritative.

## 9. Out of scope

- Website auditing, URL crawling, shop scoring, browser-agent shopping tests, or fix kits
- FastMoss/Zernio/private data integrations in the hackathon build
- Customer-level or order-level data
- Sales forecasting, causal attribution, or automated ad spend
- Purchases, account creation, or changes to external systems
- Exact digital twins of uploaded products
- Seller verification, price comparison, warranty verification, or purchasing recommendations

## 10. Tech stack

- Next.js App Router, React, TypeScript
- Three.js, React Three Fiber, Drei
- better-sqlite3 for local collection history and direction reuse
- Zod for the request boundary
- authenticated Codex CLI using GPT-5.6 structured output
- Codex live web search for missing product-page resolution
- Codex live web search for country-specific seller pages
- Vitest for domain tests; Playwright for optional visual smoke testing
- `shell.nix` + `.envrc` for reproducible local setup

## 11. Acceptance criteria

1. `npm run dev` opens the CSV gate at `/`; `/runway` redirects to `/`; `/console` returns 404.
2. Loading the demo produces a five-product direction and opens the 3D show.
3. The RTX product is the collection star under the deterministic sample; the other four products receive evidence-derived supporting roles.
4. Every shown product has a role, insight, campaign angle, next action, and supporting metrics.
5. Synthetic/demo data is visibly labeled and the brief says it is not verified.
6. The action plan downloads and contains all five products, the finale, trust label, model label, product links, and no-forecast disclaimer.
7. Codex CLI failure does not break the flow and is visibly labeled as deterministic fallback.
8. Raw CSV stays in the browser; known private columns never appear in the stored or transmitted summary.
9. Re-importing identical evidence returns the SQLite-cached GPT direction without launching Codex again.
10. Recent collections can be reopened and forgotten from the gate.
11. Product evidence cards have one purchase action—country discovery—and every outbound seller link is a normalized exact local product page.
12. A linked product page with safe preview metadata appears as accurate product media in the scene; blocked/missing media retains the procedural model.
13. Country exploration opens a contained flat world map, accepts a typed country, presents only safe exact seller URLs, and reuses a fresh SQLite result.
14. A discoverable keyboard guide covers product navigation, direct look selection, playback, finale, camera follow, seller map, export, and overlay dismissal without firing while the user types in a form field.
15. No runtime code references ports 4011 or 4012.
16. `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build` pass.

## 12. Demo story

1. Open with the question: “Which product should lead the next campaign?”
2. Drop in the synthetic product report.
3. Let GPT-5.6 cast the collection.
4. Select the DJI look and show the linked page's accurate product preview replacing the fallback mesh.
5. Open the world map, choose a country, and inspect the clearly caveated local seller pages.
6. Show the concrete campaign action, skip to the finale, and download the action plan.

The creative reveal is not another chart: the data becomes a launch narrative and a usable marketing decision.
