import { describe, expect, it } from "vitest";
import { extractProductImageUrl } from "@/lib/products/media";

describe("product-page media extraction", () => {
  it("prefers secure Open Graph media and resolves relative links", () => {
    const html = [
      '<meta name="twitter:image" content="https://cdn.example.com/twitter.jpg">',
      '<meta content="/images/product.webp?size=large&amp;view=front" property="og:image:secure_url">',
      '<meta property="og:image" content="https://cdn.example.com/open-graph.jpg">',
    ].join("");
    expect(extractProductImageUrl(html, "https://shop.example.com/products/camera")).toBe(
      "https://shop.example.com/images/product.webp?size=large&view=front",
    );
  });

  it("drops unsafe image metadata", () => {
    expect(extractProductImageUrl('<meta property="og:image" content="http://127.0.0.1/private.png">', "https://shop.example.com/product"))
      .toBeNull();
    expect(extractProductImageUrl('<meta property="og:image" content="javascript:alert(1)">', "https://shop.example.com/product"))
      .toBeNull();
  });
});
