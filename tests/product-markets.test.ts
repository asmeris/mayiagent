import { describe, expect, it } from "vitest";
import { normalizeProductMarket } from "@/lib/products/markets";

const input = {
  productId: "osmo-pocket-3",
  name: "DJI Osmo Pocket 3",
  category: "pocket_camera",
  productUrl: "https://www.dji.com/osmo-pocket-3",
  country: "Taiwan",
};

describe("country-specific product seller results", () => {
  it("keeps exact public listings and removes unsafe, duplicate, and low-confidence output", () => {
    const result = normalizeProductMarket(input, {
      productId: input.productId,
      countryName: "Taiwan",
      countryCode: "tw",
      latitude: 23.7,
      longitude: 121,
      status: "found",
      rationale: "Exact model pages were found for Taiwan.",
      sellers: [
        {
          sellerName: "DJI Taiwan",
          url: "https://store.dji.com/tw/product/osmo-pocket-3",
          sellerType: "manufacturer",
          availability: "listed",
          price: "NT$15,490",
          currency: "twd",
          confidence: "high",
          evidence: "Exact model page.",
          shippingNote: "Confirm delivery postcode.",
        },
        {
          sellerName: "Duplicate",
          url: "https://store.dji.com/tw/product/osmo-pocket-3",
          sellerType: "retailer",
          availability: "unknown",
          price: "",
          currency: "",
          confidence: "medium",
          evidence: "Duplicate.",
          shippingNote: "",
        },
        {
          sellerName: "Localhost",
          url: "https://127.0.0.1/product",
          sellerType: "marketplace",
          availability: "in-stock",
          price: "NT$1",
          currency: "TWD",
          confidence: "high",
          evidence: "Unsafe.",
          shippingNote: "",
        },
        {
          sellerName: "Uncertain seller",
          url: "https://shop.example.com/osmo",
          sellerType: "retailer",
          availability: "unknown",
          price: "",
          currency: "",
          confidence: "low",
          evidence: "Model is unclear.",
          shippingNote: "",
        },
      ],
    });
    expect(result).toMatchObject({
      status: "found",
      countryCode: "TW",
      latitude: 23.7,
      longitude: 121,
    });
    expect(result.sellers).toHaveLength(1);
    expect(result.sellers[0]).toMatchObject({ sellerName: "DJI Taiwan", currency: "TWD", confidence: "high" });
  });

  it("rejects a mismatched product identity or invalid coordinates", () => {
    const result = normalizeProductMarket(input, {
      productId: "different-product",
      countryName: "Taiwan",
      countryCode: "TW",
      latitude: 200,
      longitude: 121,
      status: "found",
      rationale: "Wrong identity.",
      sellers: [],
    });
    expect(result.status).toBe("not-found");
    expect(result.sellers).toEqual([]);
    expect(result.countryCode).toBe("");
  });
});
