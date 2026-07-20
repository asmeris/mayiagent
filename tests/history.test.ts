import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { buildDeterministicDirection } from "@/lib/director/analyze";
import { CollectionHistoryStore, PRODUCT_MARKET_CACHE_MS, collectionFingerprint, directionForImport } from "@/lib/history/sqlite";
import { parseEvidenceCsv } from "@/lib/import/csv";
import type { ProductLinkResolution, ProductLookupInput } from "@/lib/products/types";
import type { ProductMarketLookupInput, ProductMarketResult } from "@/lib/products/market-types";

const stores: CollectionHistoryStore[] = [];

afterEach(() => {
  for (const store of stores.splice(0)) store.close();
});

async function sample() {
  const csv = await readFile(new URL("../public/samples/product-performance-demo.csv", import.meta.url), "utf8");
  const summary = parseEvidenceCsv(csv, "first.csv", "2026-07-20T10:00:00.000Z");
  const direction = { ...buildDeterministicDirection(summary), model: "gpt-test" };
  return { summary, direction };
}

describe("local SQLite collection history", () => {
  it("recognizes the same evidence across filenames and import times", async () => {
    const { summary } = await sample();
    expect(collectionFingerprint(summary)).toBe(collectionFingerprint({
      ...summary,
      fileName: "renamed.csv",
      importedAt: "2026-07-21T01:00:00.000Z",
    }));
    expect(collectionFingerprint(summary)).not.toBe(collectionFingerprint({
      ...summary,
      totals: { ...summary.totals, orders: summary.totals.orders + 1 },
    }));
  });

  it("saves, reopens, reuses, lists, and forgets a normalized collection", async () => {
    const { summary, direction } = await sample();
    const store = new CollectionHistoryStore(":memory:");
    stores.push(store);
    const id = store.save(summary, { direction });

    expect(store.find(id)?.summary.fileName).toBe("first.csv");
    expect(store.findReusable(summary)?.direction.model).toBe("gpt-test");
    store.touch(id);
    expect(store.list()).toMatchObject([{
      id,
      collectionTitle: "The Performance Edit",
      productCount: 5,
      reuseCount: 1,
    }]);
    expect(store.delete(id)).toBe(true);
    expect(store.find(id)).toBeNull();
  });

  it("does not make a temporary deterministic fallback a permanent cache hit", async () => {
    const { summary } = await sample();
    const store = new CollectionHistoryStore(":memory:");
    stores.push(store);
    store.save(summary, { direction: buildDeterministicDirection(summary), warning: "CLI unavailable" });
    expect(store.findReusable(summary)).toBeNull();
  });

  it("adapts a reused direction to the current import timestamp", async () => {
    const { direction } = await sample();
    const reused = directionForImport(direction, "2026-07-21T02:00:00.000Z");
    expect(reused.sourceImportedAt).toBe("2026-07-21T02:00:00.000Z");
    expect(reused.products).toEqual(direction.products);
  });

  it("caches a resolved public product link separately from collection history", () => {
    const store = new CollectionHistoryStore(":memory:");
    stores.push(store);
    const input: ProductLookupInput = {
      productId: "mac-mini-m4",
      name: "Apple Mac mini M4",
      platforms: ["apple"],
      sources: ["merchant_upload"],
    };
    const resolution: ProductLinkResolution = {
      productId: input.productId,
      status: "found",
      url: "https://www.apple.com/shop/buy-mac/mac-mini",
      sourceName: "Apple",
      pageTitle: "Buy Mac mini",
      confidence: "high",
      rationale: "Exact manufacturer page.",
      resolvedAt: "2026-07-20T00:00:00.000Z",
      model: "gpt-test",
    };
    store.saveProductLink(input, resolution);
    expect(store.findProductLink(input)).toEqual(resolution);
    store.touchProductLink(input);
    expect(store.findProductLink({ ...input, name: "Different product" })).toBeNull();
  });

  it("caches country seller results separately and honors freshness", () => {
    expect(PRODUCT_MARKET_CACHE_MS).toBe(7 * 24 * 60 * 60 * 1_000);
    const store = new CollectionHistoryStore(":memory:");
    stores.push(store);
    const input: ProductMarketLookupInput = {
      productId: "osmo-pocket-3",
      name: "DJI Osmo Pocket 3",
      country: "Taiwan",
    };
    const result: ProductMarketResult = {
      productId: input.productId,
      countryName: "Taiwan",
      countryCode: "TW",
      latitude: 23.7,
      longitude: 121,
      status: "found",
      sellers: [{
        sellerName: "DJI Taiwan",
        url: "https://store.dji.com/tw/product/osmo-pocket-3",
        sellerType: "manufacturer",
        availability: "listed",
        price: "",
        currency: "",
        confidence: "high",
        evidence: "Exact model page.",
        shippingNote: "Confirm local delivery.",
      }],
      rationale: "Exact page found.",
      checkedAt: "2026-07-20T00:00:00.000Z",
      model: "gpt-test",
    };
    store.saveProductMarket(input, result);
    expect(store.findProductMarket(input)).toEqual(result);
    expect(store.findProductMarket(input, -1)).toBeNull();
    store.touchProductMarket(input);
    expect(store.findProductMarket({ ...input, country: "Japan" })).toBeNull();
  });
});
