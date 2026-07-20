import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { buildDeterministicDirection } from "@/lib/director/analyze";
import { campaignBriefMarkdown } from "@/lib/director/brief";
import { parseEvidenceCsv } from "@/lib/import/csv";

describe("campaign action plan", () => {
  it("exports roles, actions, evidence, and the trust label", async () => {
    const csv = await readFile(new URL("../public/samples/product-performance-demo.csv", import.meta.url), "utf8");
    const summary = parseEvidenceCsv(csv);
    const markdown = campaignBriefMarkdown(summary, buildDeterministicDirection(summary));
    expect(markdown).toContain("# The Performance Edit");
    expect(markdown).toContain("## NVIDIA RTX 6000 Ada Generation — Star");
    expect(markdown).toContain("**Campaign angle:**");
    expect(markdown).toContain("**Next action:**");
    expect(markdown).toContain("**Collection position:** #1 of 5 by reported sales");
    expect(markdown).toContain("**Uploaded data source:** synthetic_demo via demo_storefront");
    expect(markdown).toContain("## DJI Osmo Pocket 3 — Hidden Gem");
    expect(markdown).toContain("## Framework Laptop 13 AMD Ryzen AI 300 — Traffic Magnet");
    expect(markdown).toContain("## Elgato Stream Deck + — Steady Performer");
    expect(markdown).toContain("## Sony WH-1000XM6 Wireless Headphones — Traffic Magnet");
    expect(markdown).toContain("https://marketplace.nvidia.com/");
    expect(markdown).toContain("not a live market-wide comparison");
    expect(markdown).toContain("Synthetic demo data — not verified");
    expect(markdown).toContain("No forecast or causal claim is implied.");
  });
});
