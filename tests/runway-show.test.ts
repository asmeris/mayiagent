import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { parseEvidenceCsv } from "@/lib/import/csv";
import {
  buildRunwayLineup,
  formatRankingValue,
  funnelFor,
  MAX_LOOKS,
  modelKindFor,
  priorityStatement,
  rankingFor,
  seasonTitle,
} from "@/lib/runway/show";

async function sampleSummary() {
  const csv = await readFile(new URL("../public/samples/product-performance-demo.csv", import.meta.url), "utf8");
  return parseEvidenceCsv(csv, "product-performance-demo.csv", "2026-07-20T10:00:00.000Z");
}

describe("runway lineup", () => {
  it("walks products best sellers first and medals the podium", async () => {
    const lineup = buildRunwayLineup(await sampleSummary());
    expect(lineup).toHaveLength(5);
    expect(lineup[0].product.name).toBe("NVIDIA RTX 6000 Ada Generation");
    expect(lineup[0].medal).toBe("gold");
    expect(lineup[0].look).toBe("01");
    expect(lineup[1].product.name).toBe("Framework Laptop 13 AMD Ryzen AI 300");
    expect(lineup[1].medal).toBe("silver");
    expect(lineup[2].product.name).toBe("DJI Osmo Pocket 3");
    expect(lineup[2].medal).toBe("bronze");
    expect(lineup[0].spotlight).toBe(1);
    expect(lineup[1].spotlight).toBeGreaterThanOrEqual(0.45);
    expect(lineup[1].spotlight).toBeLessThan(1);
  });

  it("caps the show at the maximum number of looks", async () => {
    const summary = await sampleSummary();
    const crowded = {
      ...summary,
      products: Array.from({ length: MAX_LOOKS + 5 }, (_, index) => ({
        ...summary.products[0],
        productId: `prod-${index}`,
        name: `Product ${index}`,
      })),
    };
    expect(buildRunwayLineup(crowded)).toHaveLength(MAX_LOOKS);
  });

  it("maps sample categories to procedural models", async () => {
    const lineup = buildRunwayLineup(await sampleSummary());
    expect(Object.fromEntries(lineup.map((entry) => [entry.product.productId, entry.model]))).toMatchObject({
      "prod-rtx6000": "gpu",
      "prod-osmo-pocket-3": "camera",
      "prod-framework-13": "laptop",
      "prod-sony-wh1000xm6": "headphones",
      "prod-stream-deck-plus": "controller",
    });
  });

  it("reports conversion only when clicks exist", async () => {
    const lineup = buildRunwayLineup(await sampleSummary());
    expect(lineup[0].conversion).toBeCloseTo(2 / 600, 5);
    const summary = await sampleSummary();
    const noClicks = {
      ...summary,
      products: [{ ...summary.products[0], metrics: { ...summary.products[0].metrics, clicks: 0 } }],
    };
    expect(buildRunwayLineup(noClicks)[0].conversion).toBeNull();
  });

  it("does not compare raw sales amounts across currencies", async () => {
    const summary = await sampleSummary();
    const mixedCurrency = {
      ...summary,
      currencies: ["JPY", "USD"],
      products: [
        { ...summary.products[0], currency: "JPY", metrics: { ...summary.products[0].metrics, grossSales: 1_000_000, orders: 1 } },
        { ...summary.products[1], currency: "USD", metrics: { ...summary.products[1].metrics, grossSales: 10_000, orders: 25 } },
      ],
    };
    const ranking = rankingFor(mixedCurrency);
    const lineup = buildRunwayLineup(mixedCurrency);
    expect(ranking).toEqual({
      metric: "orders",
      label: "reported orders",
      description: "ranked by orders because sales use multiple currencies",
    });
    expect(lineup[0].product.currency).toBe("USD");
    expect(formatRankingValue(lineup[0].product, ranking)).toBe("25 orders");
  });

  it("turns the leading product into a plain-English priority", async () => {
    const summary = await sampleSummary();
    const ranking = rankingFor(summary);
    const lineup = buildRunwayLineup(summary);
    expect(priorityStatement(lineup.map((entry) => entry.product), ranking)).toBe("NVIDIA RTX 6000 Ada Generation represents 37% of USD reported sales in this collection.");
  });
});

describe("runway funnel hologram", () => {
  it("normalizes five steps on a log scale with the largest bar at full height", async () => {
    const summary = await sampleSummary();
    const funnel = funnelFor(summary.products[0]);
    expect(funnel.map((step) => step.id)).toEqual(["impressions", "views", "clicks", "addToCarts", "orders"]);
    expect(funnel[0].height).toBe(1);
    expect(funnel[4].value).toBe(2);
    expect(funnel[4].height).toBeGreaterThanOrEqual(0.14);
    expect(funnel[4].height).toBeLessThan(1);
  });
});

describe("runway model and season helpers", () => {
  it("detects model kinds from category and product names", () => {
    expect(modelKindFor("workstation_gpu", "NVIDIA RTX 6000")).toBe("gpu");
    expect(modelKindFor(undefined, "GeForce graphics card")).toBe("gpu");
    expect(modelKindFor("desktop_computer", "Apple Mac mini M4")).toBe("desktop");
    expect(modelKindFor("pocket_camera", "DJI Osmo Pocket 3")).toBe("camera");
    expect(modelKindFor("laptop", "Notebook 14")).toBe("laptop");
    expect(modelKindFor("headphones", "Wireless audio")).toBe("headphones");
    expect(modelKindFor("creator_controller", "Stream Deck +")).toBe("controller");
    expect(modelKindFor("shoes", "Runner sneaker")).toBe("crystal");
  });

  it("labels the demo date range as a fashion season", () => {
    expect(seasonTitle({ start: "2026-07-14", end: "2026-07-20" })).toBe("FW ’26 · Jul 14 – 20");
    expect(seasonTitle({ start: "2026-02-01", end: "2026-03-04" })).toBe("SS ’26 · Feb 1 – Mar 4");
    expect(seasonTitle({ start: "2026-07-14", end: "2026-07-14" })).toBe("FW ’26 · Jul 14");
  });
});
