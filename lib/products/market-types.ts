export const SELLER_TYPES = ["manufacturer", "authorized-retailer", "retailer", "marketplace"] as const;
export const AVAILABILITY_STATES = ["listed", "in-stock", "out-of-stock", "preorder", "unknown"] as const;

export type SellerType = (typeof SELLER_TYPES)[number];
export type AvailabilityState = (typeof AVAILABILITY_STATES)[number];

export interface ProductMarketLookupInput {
  productId: string;
  name: string;
  category?: string;
  productUrl?: string;
  country: string;
}

export interface SellerListing {
  sellerName: string;
  url: string;
  sellerType: SellerType;
  availability: AvailabilityState;
  price: string;
  currency: string;
  confidence: "high" | "medium";
  evidence: string;
  shippingNote: string;
}

export interface ProductMarketResult {
  productId: string;
  countryName: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  status: "found" | "not-found";
  sellers: SellerListing[];
  rationale: string;
  checkedAt: string;
  model: string;
}

export interface ProductMarketResponse {
  result: ProductMarketResult;
  cached: boolean;
  cacheKey?: string;
  warning?: string;
}

export function isProductMarketResponse(value: unknown): value is ProductMarketResponse {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ProductMarketResponse>;
  const result = candidate.result;
  return typeof candidate.cached === "boolean"
    && Boolean(result)
    && typeof result?.productId === "string"
    && typeof result.countryName === "string"
    && typeof result.countryCode === "string"
    && Number.isFinite(result.latitude)
    && result.latitude >= -90
    && result.latitude <= 90
    && Number.isFinite(result.longitude)
    && result.longitude >= -180
    && result.longitude <= 180
    && (result.status === "found" || result.status === "not-found")
    && Array.isArray(result.sellers)
    && typeof result.rationale === "string"
    && typeof result.checkedAt === "string"
    && typeof result.model === "string"
    && result.sellers.every((seller) => seller
      && typeof seller.sellerName === "string"
      && typeof seller.url === "string"
      && SELLER_TYPES.includes(seller.sellerType)
      && AVAILABILITY_STATES.includes(seller.availability)
      && (seller.confidence === "high" || seller.confidence === "medium")
      && typeof seller.price === "string"
      && typeof seller.currency === "string"
      && typeof seller.evidence === "string"
      && typeof seller.shippingNote === "string");
}
