import type { EvidenceImportSummary, EvidenceProductSummary } from "@/lib/import/csv";

export type ModelKind = "gpu" | "desktop" | "camera" | "laptop" | "headphones" | "controller" | "crystal";
export type Medal = "gold" | "silver" | "bronze";
export type RankingMetric = "grossSales" | "orders" | "views" | "clicks" | "impressions";

export interface RunwayRanking {
  metric: RankingMetric;
  label: string;
  description: string;
}

export interface FunnelStep {
  id: "impressions" | "views" | "clicks" | "addToCarts" | "orders";
  label: string;
  value: number;
  /** 0..1 bar height on a log scale so tiny order counts stay visible next to impressions. */
  height: number;
}

export interface RunwayEntry {
  product: EvidenceProductSummary;
  /** 0-based position in the walk order. */
  rank: number;
  /** Fashion-show style look number, e.g. "03". */
  look: string;
  medal: Medal | null;
  /** 0.45..1 spotlight strength derived from the honest ranking metric. */
  spotlight: number;
  /** 0.35..1 confetti burst size derived from units sold. */
  confetti: number;
  funnel: FunnelStep[];
  /** orders / clicks, or null when no clicks were reported. */
  conversion: number | null;
  model: ModelKind;
  accent: string;
}

/** The show stays watchable (and fast) by capping the lineup. */
export const MAX_LOOKS = 12;
export const WALK_SECONDS = 4.6;
export const POSE_SECONDS = 6;

const MEDALS: Medal[] = ["gold", "silver", "bronze"];
const CRYSTAL_ACCENTS = ["#c9f15a", "#8ecfff", "#ffc85a", "#ff8ad8", "#a78bfa"];

export function modelKindFor(category: string | undefined, name: string): ModelKind {
  const haystack = `${category ?? ""} ${name}`.toLowerCase();
  if (/(?:gpu|graphics|geforce|rtx|radeon|video_?card)/.test(haystack)) return "gpu";
  if (/(?:camera|gimbal|osmo|pocket cam)/.test(haystack)) return "camera";
  if (/(?:laptop|notebook)/.test(haystack)) return "laptop";
  if (/(?:headphones?|headsets?|earphones?|earbuds?|wh-\d)/.test(haystack)) return "headphones";
  if (/(?:creator.?controller|stream deck|macro ?pad|control deck|production console|audio mixer)/.test(haystack)) return "controller";
  if (/(?:desktop|computer|workstation|mac ?mini|mini ?pc|all-in-one|\bpc\b)/.test(haystack)) return "desktop";
  return "crystal";
}

export function accentFor(model: ModelKind, name: string): string {
  if (model === "gpu") return "#76e04c";
  if (model === "desktop") return "#8ecfff";
  if (model === "camera") return "#ff8ad8";
  if (model === "laptop") return "#a78bfa";
  if (model === "headphones") return "#ffc85a";
  if (model === "controller") return "#62e6c8";
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) hash = (hash * 31 + name.charCodeAt(index)) >>> 0;
  return CRYSTAL_ACCENTS[hash % CRYSTAL_ACCENTS.length];
}

export function funnelFor(product: EvidenceProductSummary): FunnelStep[] {
  const raw: Array<[FunnelStep["id"], string, number]> = [
    ["impressions", "Impressions", product.metrics.impressions],
    ["views", "Views", product.metrics.views],
    ["clicks", "Clicks", product.metrics.clicks],
    ["addToCarts", "Add to carts", product.metrics.addToCarts],
    ["orders", "Orders", product.metrics.orders],
  ];
  const largest = Math.max(...raw.map(([, , value]) => value), 1);
  const scale = Math.log10(largest + 1);
  return raw.map(([id, label, value]) => ({
    id,
    label,
    value,
    height: value > 0 ? Math.max(0.14, Math.log10(value + 1) / scale) : 0.045,
  }));
}

export function rankingValue(product: EvidenceProductSummary, metric: RankingMetric): number {
  return product.metrics[metric];
}

export function rankingFor(summary: EvidenceImportSummary): RunwayRanking {
  const has = (metric: RankingMetric) => summary.products.some((product) => rankingValue(product, metric) > 0);
  if (summary.currencies.length <= 1 && has("grossSales")) {
    return { metric: "grossSales", label: "reported sales", description: "ranked by reported sales" };
  }
  if (has("orders")) {
    return {
      metric: "orders",
      label: "reported orders",
      description: summary.currencies.length > 1
        ? "ranked by orders because sales use multiple currencies"
        : "ranked by reported orders",
    };
  }
  if (has("views")) return { metric: "views", label: "reported views", description: "ranked by reported views" };
  if (has("clicks")) return { metric: "clicks", label: "reported clicks", description: "ranked by reported clicks" };
  return { metric: "impressions", label: "reported impressions", description: "ranked by reported impressions" };
}

export function formatRankingValue(product: EvidenceProductSummary, ranking: RunwayRanking): string {
  const value = rankingValue(product, ranking.metric);
  if (ranking.metric === "grossSales") return formatMoney(value, product.currency);
  return `${formatCount(value)} ${ranking.label.replace("reported ", "")}`;
}

export function priorityStatement(products: EvidenceProductSummary[], ranking: RunwayRanking, product = products[0]): string {
  const total = products.reduce((sum, item) => sum + rankingValue(item, ranking.metric), 0);
  const share = total > 0 ? Math.round((rankingValue(product, ranking.metric) / total) * 100) : 0;
  const basis = ranking.metric === "grossSales" && product.currency
    ? `${product.currency} reported sales`
    : ranking.label;
  return `${product.name} represents ${share}% of ${basis} in this collection.`;
}

export function buildRunwayLineup(summary: EvidenceImportSummary): RunwayEntry[] {
  const ranking = rankingFor(summary);
  const ordered = [...summary.products]
    .sort((a, b) => rankingValue(b, ranking.metric) - rankingValue(a, ranking.metric) || b.metrics.orders - a.metrics.orders || b.metrics.views - a.metrics.views || a.name.localeCompare(b.name))
    .slice(0, MAX_LOOKS);
  const topRankValue = Math.max(...ordered.map((product) => rankingValue(product, ranking.metric)), 1);
  const topUnits = Math.max(...ordered.map((product) => product.metrics.unitsSold), 1);
  return ordered.map((product, rank) => {
    const model = modelKindFor(product.category, product.name);
    return {
      product,
      rank,
      look: String(rank + 1).padStart(2, "0"),
      medal: MEDALS[rank] ?? null,
      spotlight: 0.45 + 0.55 * (rankingValue(product, ranking.metric) / topRankValue),
      confetti: 0.35 + 0.65 * (product.metrics.unitsSold / topUnits),
      funnel: funnelFor(product),
      conversion: product.metrics.clicks > 0 ? product.metrics.orders / product.metrics.clicks : null,
      model,
      accent: accentFor(model, product.name),
    };
  });
}

function monthDay(date: Date): string {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
}

/** Fashion-season label plus a compact date range, e.g. "FW ’26 · Jul 14 – 20". */
export function seasonTitle(dateRange: { start: string; end: string }): string {
  const start = new Date(`${dateRange.start}T00:00:00Z`);
  const end = new Date(`${dateRange.end}T00:00:00Z`);
  if (Number.isNaN(start.valueOf()) || Number.isNaN(end.valueOf())) return "This season";
  const season = start.getUTCMonth() < 6 ? "SS" : "FW";
  const year = String(start.getUTCFullYear()).slice(2);
  if (dateRange.start === dateRange.end) return `${season} ’${year} · ${monthDay(start)}`;
  const sameMonth = start.getUTCFullYear() === end.getUTCFullYear() && start.getUTCMonth() === end.getUTCMonth();
  const range = sameMonth
    ? `${monthDay(start)} – ${end.getUTCDate()}`
    : `${monthDay(start)} – ${monthDay(end)}`;
  return `${season} ’${year} · ${range}`;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat(undefined, {
    notation: value >= 10_000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatMoney(value: number, currency: string): string {
  if (!currency) return "—";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    notation: value >= 100_000 ? "compact" : "standard",
    maximumFractionDigits: value >= 100_000 ? 1 : 0,
  }).format(value);
}
