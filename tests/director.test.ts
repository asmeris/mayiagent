import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { buildDeterministicDirection } from "@/lib/director/analyze";
import { isCollectionDirection } from "@/lib/director/types";
import { parseEvidenceCsv } from "@/lib/import/csv";

async function sampleDirection() {
  const csv = await readFile(new URL("../public/samples/product-performance-demo.csv", import.meta.url), "utf8");
  const summary = parseEvidenceCsv(csv, "product-performance-demo.csv", "2026-07-20T10:00:00.000Z");
  return { summary, direction: buildDeterministicDirection(summary) };
}

describe("collection director fallback", () => {
  it("turns the demo into distinct evidence-backed product roles", async () => {
    const { direction } = await sampleDirection();
    expect(direction.model).toBe("deterministic-fallback");
    expect(direction.products).toHaveLength(5);
    expect(direction.products[0]).toMatchObject({
      productId: "prod-rtx6000",
      role: "star",
      headline: "NVIDIA RTX 6000 Ada Generation leads this collection",
    });
    expect(direction.products.map(({ productId, role }) => ({ productId, role }))).toEqual([
      { productId: "prod-rtx6000", role: "star" },
      { productId: "prod-framework-13", role: "traffic-magnet" },
      { productId: "prod-osmo-pocket-3", role: "hidden-gem" },
      { productId: "prod-sony-wh1000xm6", role: "traffic-magnet" },
      { productId: "prod-stream-deck-plus", role: "steady-performer" },
    ]);
    expect(direction.products.every((product) => product.evidence.length >= 4)).toBe(true);
    expect(isCollectionDirection(direction)).toBe(true);
  });

  it("keeps the direction tied to the exact imported summary", async () => {
    const { summary, direction } = await sampleDirection();
    expect(direction.sourceImportedAt).toBe(summary.importedAt);
    expect(direction.products.map((product) => product.productId).sort())
      .toEqual(summary.products.map((product) => product.productId).sort());
  });

  it("rejects incomplete saved direction objects", async () => {
    const { direction } = await sampleDirection();
    expect(isCollectionDirection({ ...direction, finaleAction: undefined })).toBe(false);
    expect(isCollectionDirection({
      ...direction,
      products: [{ ...direction.products[0], evidence: ["valid", 12] }],
    })).toBe(false);
  });

  it("describes later-period movement as reported evidence rather than a forecast", () => {
    const csv = [
      "date,product_id,product_name,currency,views,clicks,orders,gross_sales",
      "2026-07-01,rising,Rising Product,USD,100,10,1,100",
      "2026-07-02,rising,Rising Product,USD,300,30,5,500",
      "2026-07-01,leader,Leader Product,USD,1000,100,20,2000",
      "2026-07-02,leader,Leader Product,USD,1000,100,20,2000",
    ].join("\n");
    const summary = parseEvidenceCsv(csv);
    const direction = buildDeterministicDirection(summary);
    const rising = direction.products.find((product) => product.productId === "rising");
    expect(rising?.role).toBe("breakout");
    expect(rising?.insight).toContain("reported movement, not a forecast");
  });
});
