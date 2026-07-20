import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import Database from "better-sqlite3";
import { isCollectionDirection, type CollectionDirection, type DirectionResponse } from "@/lib/director/types";
import { isEvidenceImportSummary, type EvidenceImportSummary } from "@/lib/import/csv";
import type { ProductLinkResolution, ProductLookupInput } from "@/lib/products/types";
import type { ProductMarketLookupInput, ProductMarketResult } from "@/lib/products/market-types";
import type { CollectionHistoryDetail, CollectionHistoryItem } from "./types";

interface HistoryRow {
  fingerprint: string;
  summary_json: string;
  direction_json: string;
  warning: string | null;
  model: string;
  created_at: string;
  last_opened_at: string;
  reuse_count: number;
}

interface ProductLinkRow {
  lookup_key: string;
  resolution_json: string;
}

interface ProductMarketRow {
  lookup_key: string;
  result_json: string;
  created_at: string;
}

// Keep seller lookups warm for a full demo week. The UI always exposes the
// original checkedAt timestamp and warns that stock and prices can change.
export const PRODUCT_MARKET_CACHE_MS = 7 * 24 * 60 * 60 * 1_000;

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([first], [second]) => first.localeCompare(second))
        .map(([key, item]) => [key, stableValue(item)]),
    );
  }
  return value;
}

export function collectionFingerprint(summary: EvidenceImportSummary): string {
  const { importedAt: _importedAt, fileName: _fileName, ...evidence } = summary;
  return createHash("sha256").update(JSON.stringify(stableValue(evidence))).digest("hex");
}

export function productLookupFingerprint(input: ProductLookupInput): string {
  return createHash("sha256").update(JSON.stringify(stableValue(input))).digest("hex");
}

export function productMarketFingerprint(input: ProductMarketLookupInput): string {
  return createHash("sha256").update(JSON.stringify(stableValue({
    ...input,
    country: input.country.trim().toLowerCase(),
  }))).digest("hex");
}

function parseRow(row: HistoryRow): CollectionHistoryDetail | null {
  try {
    const summary: unknown = JSON.parse(row.summary_json);
    const direction: unknown = JSON.parse(row.direction_json);
    if (!isEvidenceImportSummary(summary) || !isCollectionDirection(direction)) return null;
    return {
      id: row.fingerprint,
      summary,
      direction,
      warning: row.warning ?? undefined,
    };
  } catch {
    return null;
  }
}

export class CollectionHistoryStore {
  private readonly database: Database.Database;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.database = new Database(path);
    this.database.pragma("journal_mode = WAL");
    this.database.pragma("foreign_keys = ON");
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS collection_history (
        fingerprint TEXT PRIMARY KEY,
        summary_json TEXT NOT NULL,
        direction_json TEXT NOT NULL,
        warning TEXT,
        model TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_opened_at TEXT NOT NULL,
        reuse_count INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS collection_history_recent
        ON collection_history(last_opened_at DESC);
      CREATE TABLE IF NOT EXISTS product_link_cache (
        lookup_key TEXT PRIMARY KEY,
        query_json TEXT NOT NULL,
        resolution_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_used_at TEXT NOT NULL,
        reuse_count INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS product_market_cache (
        lookup_key TEXT PRIMARY KEY,
        query_json TEXT NOT NULL,
        result_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_used_at TEXT NOT NULL,
        reuse_count INTEGER NOT NULL DEFAULT 0
      );
    `);
  }

  find(id: string): CollectionHistoryDetail | null {
    const row = this.database.prepare("SELECT * FROM collection_history WHERE fingerprint = ?").get(id) as HistoryRow | undefined;
    return row ? parseRow(row) : null;
  }

  findReusable(summary: EvidenceImportSummary): CollectionHistoryDetail | null {
    const detail = this.find(collectionFingerprint(summary));
    if (!detail || detail.direction.model === "deterministic-fallback") return null;
    return detail;
  }

  save(summary: EvidenceImportSummary, result: DirectionResponse): string {
    const id = collectionFingerprint(summary);
    const now = new Date().toISOString();
    this.database.prepare(`
      INSERT INTO collection_history (
        fingerprint, summary_json, direction_json, warning, model, created_at, last_opened_at, reuse_count
      ) VALUES (
        @fingerprint, @summary, @direction, @warning, @model, @now, @now, 0
      )
      ON CONFLICT(fingerprint) DO UPDATE SET
        summary_json = excluded.summary_json,
        direction_json = excluded.direction_json,
        warning = excluded.warning,
        model = excluded.model,
        last_opened_at = excluded.last_opened_at
    `).run({
      fingerprint: id,
      summary: JSON.stringify(summary),
      direction: JSON.stringify(result.direction),
      warning: result.warning ?? null,
      model: result.direction.model,
      now,
    });
    this.database.prepare(`
      DELETE FROM collection_history
      WHERE fingerprint NOT IN (
        SELECT fingerprint FROM collection_history ORDER BY last_opened_at DESC LIMIT 50
      )
    `).run();
    return id;
  }

  touch(id: string): void {
    this.database.prepare(`
      UPDATE collection_history
      SET last_opened_at = ?, reuse_count = reuse_count + 1
      WHERE fingerprint = ?
    `).run(new Date().toISOString(), id);
  }

  list(limit = 8): CollectionHistoryItem[] {
    const safeLimit = Math.max(1, Math.min(Math.trunc(limit), 50));
    const rows = this.database.prepare("SELECT * FROM collection_history ORDER BY last_opened_at DESC LIMIT ?").all(safeLimit) as HistoryRow[];
    return rows.flatMap((row) => {
      const detail = parseRow(row);
      if (!detail) return [];
      return [{
        id: row.fingerprint,
        collectionTitle: detail.direction.collectionTitle,
        productNames: detail.summary.products.slice(0, 3).map((product) => product.name),
        productCount: detail.summary.products.length,
        dateRange: detail.summary.dateRange,
        dataStatus: detail.summary.dataStatus,
        model: row.model,
        createdAt: row.created_at,
        lastOpenedAt: row.last_opened_at,
        reuseCount: row.reuse_count,
      }];
    });
  }

  delete(id: string): boolean {
    return this.database.prepare("DELETE FROM collection_history WHERE fingerprint = ?").run(id).changes > 0;
  }

  findProductLink(input: ProductLookupInput): ProductLinkResolution | null {
    const key = productLookupFingerprint(input);
    const row = this.database.prepare("SELECT lookup_key, resolution_json FROM product_link_cache WHERE lookup_key = ?").get(key) as ProductLinkRow | undefined;
    if (!row) return null;
    try {
      const resolution = JSON.parse(row.resolution_json) as ProductLinkResolution;
      if (resolution.productId !== input.productId || resolution.status !== "found" || typeof resolution.url !== "string") return null;
      return resolution;
    } catch {
      return null;
    }
  }

  saveProductLink(input: ProductLookupInput, resolution: ProductLinkResolution): string {
    const key = productLookupFingerprint(input);
    const now = new Date().toISOString();
    this.database.prepare(`
      INSERT INTO product_link_cache (
        lookup_key, query_json, resolution_json, created_at, last_used_at, reuse_count
      ) VALUES (@key, @query, @resolution, @now, @now, 0)
      ON CONFLICT(lookup_key) DO UPDATE SET
        query_json = excluded.query_json,
        resolution_json = excluded.resolution_json,
        last_used_at = excluded.last_used_at
    `).run({
      key,
      query: JSON.stringify(input),
      resolution: JSON.stringify(resolution),
      now,
    });
    return key;
  }

  touchProductLink(input: ProductLookupInput): void {
    this.database.prepare(`
      UPDATE product_link_cache
      SET last_used_at = ?, reuse_count = reuse_count + 1
      WHERE lookup_key = ?
    `).run(new Date().toISOString(), productLookupFingerprint(input));
  }

  findProductMarket(input: ProductMarketLookupInput, maxAgeMs = PRODUCT_MARKET_CACHE_MS): ProductMarketResult | null {
    const key = productMarketFingerprint(input);
    const row = this.database.prepare(`
      SELECT lookup_key, result_json, created_at
      FROM product_market_cache
      WHERE lookup_key = ?
    `).get(key) as ProductMarketRow | undefined;
    if (!row || Date.now() - new Date(row.created_at).valueOf() > maxAgeMs) return null;
    try {
      const result = JSON.parse(row.result_json) as ProductMarketResult;
      if (result.productId !== input.productId || result.status !== "found" || result.sellers.length === 0) return null;
      return result;
    } catch {
      return null;
    }
  }

  saveProductMarket(input: ProductMarketLookupInput, result: ProductMarketResult): string {
    const key = productMarketFingerprint(input);
    const now = new Date().toISOString();
    this.database.prepare(`
      INSERT INTO product_market_cache (
        lookup_key, query_json, result_json, created_at, last_used_at, reuse_count
      ) VALUES (@key, @query, @result, @now, @now, 0)
      ON CONFLICT(lookup_key) DO UPDATE SET
        query_json = excluded.query_json,
        result_json = excluded.result_json,
        created_at = excluded.created_at,
        last_used_at = excluded.last_used_at
    `).run({
      key,
      query: JSON.stringify(input),
      result: JSON.stringify(result),
      now,
    });
    return key;
  }

  touchProductMarket(input: ProductMarketLookupInput): void {
    this.database.prepare(`
      UPDATE product_market_cache
      SET last_used_at = ?, reuse_count = reuse_count + 1
      WHERE lookup_key = ?
    `).run(new Date().toISOString(), productMarketFingerprint(input));
  }

  close(): void {
    this.database.close();
  }
}

function configuredDatabasePath(): string {
  const configured = process.env.MAYI_SQLITE_PATH?.trim();
  if (!configured) return join(process.cwd(), "data", "mayiagent.sqlite");
  return isAbsolute(configured) ? configured : resolve(/* turbopackIgnore: true */ process.cwd(), configured);
}

const historyGlobal = globalThis as typeof globalThis & { mayiagentHistory?: CollectionHistoryStore };

export function collectionHistory(): CollectionHistoryStore {
  if (!historyGlobal.mayiagentHistory) {
    historyGlobal.mayiagentHistory = new CollectionHistoryStore(configuredDatabasePath());
  }
  return historyGlobal.mayiagentHistory;
}

export function directionForImport(direction: CollectionDirection, importedAt: string): CollectionDirection {
  return { ...direction, sourceImportedAt: importedAt };
}
