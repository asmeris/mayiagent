export const PRODUCT_ROLES = [
  "star",
  "traffic-magnet",
  "hidden-gem",
  "breakout",
  "rescue-mission",
  "steady-performer",
] as const;

export type ProductRole = (typeof PRODUCT_ROLES)[number];

export interface ProductDirection {
  productId: string;
  role: ProductRole;
  headline: string;
  insight: string;
  campaignAngle: string;
  nextAction: string;
  evidence: string[];
}

export interface CollectionDirection {
  version: 1;
  sourceImportedAt: string;
  collectionTitle: string;
  thesis: string;
  products: ProductDirection[];
  finaleHeadline: string;
  finaleAction: string;
  model: string;
}

export interface DirectionResponse {
  direction: CollectionDirection;
  warning?: string;
  cached?: boolean;
  cacheKey?: string;
  historyWarning?: string;
}

export function isCollectionDirection(value: unknown): value is CollectionDirection {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<CollectionDirection>;
  return candidate.version === 1
    && typeof candidate.sourceImportedAt === "string"
    && typeof candidate.collectionTitle === "string"
    && typeof candidate.thesis === "string"
    && typeof candidate.finaleHeadline === "string"
    && typeof candidate.finaleAction === "string"
    && typeof candidate.model === "string"
    && Array.isArray(candidate.products)
    && candidate.products.length > 0
    && candidate.products.every((product) => product
      && typeof product.productId === "string"
      && PRODUCT_ROLES.includes(product.role)
      && typeof product.headline === "string"
      && typeof product.insight === "string"
      && typeof product.campaignAngle === "string"
      && typeof product.nextAction === "string"
      && Array.isArray(product.evidence)
      && product.evidence.every((item) => typeof item === "string"));
}
