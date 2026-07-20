import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { parseEvidenceCsv } from "@/lib/import/csv";

describe("business evidence CSV import", () => {
  it("normalizes and totals the synthetic five-product sample", async () => {
    const csv = await readFile(new URL("../public/samples/product-performance-demo.csv", import.meta.url), "utf8");
    const summary = parseEvidenceCsv(csv, "product-performance-demo.csv", "2026-07-20T10:00:00.000Z");

    expect(summary.dataStatus).toBe("synthetic");
    expect(summary.originalRowCount).toBe(6);
    expect(summary.rowCount).toBe(6);
    expect(summary.products).toHaveLength(5);
    expect(summary.dateRange).toEqual({ start: "2026-07-14", end: "2026-07-19" });
    expect(summary.totals).toMatchObject({
      impressions: 69_500,
      views: 50_500,
      clicks: 3_100,
      orders: 42,
      unitsSold: 42,
      grossSales: 36_658,
    });
    expect(summary.salesByCurrency).toEqual({ USD: 36_658 });
    expect(summary.products[0]).toMatchObject({
      name: "NVIDIA RTX 6000 Ada Generation",
      currency: "USD",
      metrics: { grossSales: 13_598 },
    });
    expect(summary.products[0].periods).toHaveLength(1);
    expect(summary.products[0].periods?.[0]).toMatchObject({ date: "2026-07-14", metrics: { orders: 2 } });
    expect(summary.products.find((product) => product.productId === "prod-framework-13")?.periods).toHaveLength(2);
  });

  it("handles quoted values, aliases, private columns, and latest-row deduplication", () => {
    const csv = [
      "record date,channel,item id,product title,product link,views,orders,units,revenue,currency,customer email",
      '2026-07-20,shopify,abc,"Workstation, Pro",https://shop.example/products/workstation,100,2,2,1200,USD,first@example.com',
      '2026-07-20,shopify,abc,"Workstation, Pro",https://shop.example/products/workstation,140,3,3,1800,USD,second@example.com',
    ].join("\n");
    const summary = parseEvidenceCsv(csv);

    expect(summary.originalRowCount).toBe(2);
    expect(summary.rowCount).toBe(1);
    expect(summary.duplicateRowsRemoved).toBe(1);
    expect(summary.removedSensitiveColumns).toEqual(["customer email"]);
    expect(summary.products[0]).toMatchObject({
      name: "Workstation, Pro",
      productUrl: "https://shop.example/products/workstation",
      metrics: { views: 140, orders: 3, unitsSold: 3, grossSales: 1800 },
    });
  });

  it("requires a product, date, and at least one recognized metric", () => {
    expect(() => parseEvidenceCsv("date,product_name\n2026-07-20,Mac mini"))
      .toThrow("at least one business metric");
    expect(() => parseEvidenceCsv("product_name,views\nMac mini,20"))
      .toThrow("date column");
    expect(() => parseEvidenceCsv("date,views\n2026-07-20,20"))
      .toThrow("product_name column");
  });

  it("rejects impossible funnels and malformed rows", () => {
    expect(() => parseEvidenceCsv("date,product_name,views,clicks\n2026-07-20,Mac mini,10,11"))
      .toThrow("clicks cannot be greater than views");
    expect(() => parseEvidenceCsv("date,product_name,views\n2026-07-20,Mac mini,10,extra"))
      .toThrow("header has 3");
  });

  it("rejects executable or credential-bearing product links", () => {
    expect(() => parseEvidenceCsv("date,product_name,product_url,views\n2026-07-20,Mac mini,javascript:alert(1),10"))
      .toThrow("complete HTTP(S) link");
    expect(() => parseEvidenceCsv("date,product_name,product_url,views\n2026-07-20,Mac mini,https://user:secret@example.com/mac,10"))
      .toThrow("complete HTTP(S) link");
  });
});
