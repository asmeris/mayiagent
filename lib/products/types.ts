export interface ProductLookupInput {
  productId: string;
  name: string;
  category?: string;
  platforms: string[];
  sources: string[];
}

export interface ProductLinkResolution {
  productId: string;
  status: "found" | "not-found";
  url?: string;
  sourceName?: string;
  pageTitle?: string;
  confidence?: "high" | "medium";
  rationale: string;
  resolvedAt: string;
  model: string;
}

export interface ProductResolveResponse {
  resolution: ProductLinkResolution;
  cached: boolean;
  cacheKey?: string;
  warning?: string;
}

export function isProductResolveResponse(value: unknown): value is ProductResolveResponse {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ProductResolveResponse>;
  const resolution = candidate.resolution;
  return typeof candidate.cached === "boolean"
    && Boolean(resolution)
    && typeof resolution?.productId === "string"
    && (resolution.status === "found" || resolution.status === "not-found")
    && typeof resolution.rationale === "string"
    && typeof resolution.resolvedAt === "string"
    && typeof resolution.model === "string"
    && (resolution.status !== "found" || typeof resolution.url === "string");
}
