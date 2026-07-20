import { describe, expect, it } from "vitest";
import { isSafePublicProductUrl, normalizeProductLink } from "@/lib/products/resolve";

const product = {
  productId: "mac-mini-m4",
  name: "Apple Mac mini M4 16GB 256GB",
  category: "desktop_computer",
  platforms: ["apple"],
  sources: ["merchant_upload"],
};

describe("live product-page resolution", () => {
  it("accepts exact public HTTPS pages and rejects local, search, shortened, or credential-bearing URLs", () => {
    expect(isSafePublicProductUrl("https://www.apple.com/shop/buy-mac/mac-mini")).toBe(true);
    expect(isSafePublicProductUrl("http://www.apple.com/shop/buy-mac/mac-mini")).toBe(false);
    expect(isSafePublicProductUrl("https://localhost:4011/product")).toBe(false);
    expect(isSafePublicProductUrl("https://127.0.0.1/product")).toBe(false);
    expect(isSafePublicProductUrl("https://192.168.1.2/product")).toBe(false);
    expect(isSafePublicProductUrl("https://[::ffff:127.0.0.1]/product")).toBe(false);
    expect(isSafePublicProductUrl("https://[fe80::1]/product")).toBe(false);
    expect(isSafePublicProductUrl("https://[ff02::1]/product")).toBe(false);
    expect(isSafePublicProductUrl("https://google.com/search?q=mac+mini")).toBe(false);
    expect(isSafePublicProductUrl("https://bit.ly/mac-mini")).toBe(false);
    expect(isSafePublicProductUrl("https://www.bit.ly/mac-mini")).toBe(false);
    expect(isSafePublicProductUrl("https://user:secret@example.com/product")).toBe(false);
  });

  it("keeps an exact medium/high-confidence match and drops ambiguous output", () => {
    const found = normalizeProductLink(product, {
      productId: product.productId,
      status: "found",
      url: "https://www.apple.com/shop/buy-mac/mac-mini",
      sourceName: "Apple",
      pageTitle: "Buy Mac mini",
      confidence: "high",
      rationale: "Exact model family on the manufacturer purchase page.",
    });
    expect(found).toMatchObject({ status: "found", sourceName: "Apple", confidence: "high" });

    const ambiguous = normalizeProductLink(product, {
      productId: product.productId,
      status: "found",
      url: "https://www.example.com/products/similar-computer",
      sourceName: "Example",
      pageTitle: "Similar computer",
      confidence: "low",
      rationale: "The exact configuration was not verified.",
    });
    expect(ambiguous.status).toBe("not-found");
    expect(ambiguous.url).toBeUndefined();
  });
});
