export const MAX_CSV_BYTES = 5_000_000;
export const MAX_CSV_ROWS = 20_000;

const METRIC_COLUMNS = [
  "impressions",
  "views",
  "clicks",
  "add_to_carts",
  "orders",
  "units_sold",
  "gross_sales",
] as const;

const KNOWN_COLUMNS = new Set([
  "date",
  "source",
  "store_id",
  "platform",
  "product_id",
  "product_url",
  "sku",
  "product_name",
  "category",
  "currency",
  "unit_price",
  "data_status",
  ...METRIC_COLUMNS,
]);

const HEADER_ALIASES: Record<string, string> = {
  record_date: "date",
  day: "date",
  channel: "platform",
  product: "product_name",
  product_title: "product_name",
  title: "product_name",
  productid: "product_id",
  item_id: "product_id",
  product_link: "product_url",
  item_url: "product_url",
  add_to_cart: "add_to_carts",
  carts: "add_to_carts",
  quantity: "units_sold",
  quantity_sold: "units_sold",
  units: "units_sold",
  gross_revenue: "gross_sales",
  revenue: "gross_sales",
  sales: "gross_sales",
  gmv: "gross_sales",
};

const SENSITIVE_COLUMNS = new Set([
  "address",
  "billing_address",
  "buyer_email",
  "buyer_name",
  "card_number",
  "customer_email",
  "customer_name",
  "customer_notes",
  "email",
  "first_name",
  "full_name",
  "last_name",
  "order_notes",
  "payment_details",
  "payment_method",
  "phone",
  "phone_number",
  "postal_address",
  "recipient_name",
  "shipping_address",
  "street_address",
]);

type MetricColumn = (typeof METRIC_COLUMNS)[number];

export interface EvidenceMetrics {
  impressions: number;
  views: number;
  clicks: number;
  addToCarts: number;
  orders: number;
  unitsSold: number;
  grossSales: number;
}

export interface EvidencePeriodSummary {
  date: string;
  metrics: EvidenceMetrics;
}

export interface EvidenceProductSummary {
  productId: string;
  productUrl?: string;
  sku?: string;
  name: string;
  category?: string;
  currency: string;
  platforms: string[];
  sources: string[];
  metrics: EvidenceMetrics;
  periods?: EvidencePeriodSummary[];
}

export interface EvidenceImportSummary {
  version: 1;
  fileName: string;
  importedAt: string;
  dataStatus: "synthetic" | "reported" | "mixed";
  originalRowCount: number;
  rowCount: number;
  duplicateRowsRemoved: number;
  removedSensitiveColumns: string[];
  ignoredColumns: string[];
  dateRange: { start: string; end: string };
  currencies: string[];
  platforms: string[];
  sources: string[];
  totals: EvidenceMetrics;
  salesByCurrency: Record<string, number>;
  products: EvidenceProductSummary[];
  warnings: string[];
}

interface NormalizedRow {
  date: string;
  source: string;
  storeId: string;
  platform: string;
  productId: string;
  productUrl?: string;
  sku?: string;
  productName: string;
  category?: string;
  currency: string;
  dataStatus: string;
  metrics: EvidenceMetrics;
}

interface AggregateProduct extends EvidenceProductSummary {
  platformSet: Set<string>;
  sourceSet: Set<string>;
  periodMap: Map<string, EvidenceMetrics>;
}

function emptyMetrics(): EvidenceMetrics {
  return {
    impressions: 0,
    views: 0,
    clicks: 0,
    addToCarts: 0,
    orders: 0,
    unitsSold: 0,
    grossSales: 0,
  };
}

function addMetrics(target: EvidenceMetrics, value: EvidenceMetrics): void {
  target.impressions += value.impressions;
  target.views += value.views;
  target.clicks += value.clicks;
  target.addToCarts += value.addToCarts;
  target.orders += value.orders;
  target.unitsSold += value.unitsSold;
  target.grossSales += value.grossSales;
}

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function isSensitiveHeader(header: string): boolean {
  if (SENSITIVE_COLUMNS.has(header)) return true;
  return /(?:^|_)(?:customer|buyer|recipient)_(?:email|phone|name|address)(?:$|_)/.test(header);
}

function parseCsvRows(csv: string): string[][] {
  if (!csv.trim()) throw new Error("This CSV file is empty.");
  if (new Blob([csv]).size > MAX_CSV_BYTES) {
    throw new Error("This CSV is larger than 5 MB. Export a smaller date range and try again.");
  }

  const input = csv.replace(/\r\n?/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"') {
      if (field.length > 0) throw new Error("The CSV contains a misplaced quote.");
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n") {
      row.push(field);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error("The CSV has an unclosed quoted value.");
  row.push(field);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  if (rows.length < 2) throw new Error("The CSV needs a header and at least one data row.");
  if (rows.length - 1 > MAX_CSV_ROWS) {
    throw new Error(`This CSV has more than ${MAX_CSV_ROWS.toLocaleString()} rows. Export a smaller date range and try again.`);
  }
  return rows;
}

function parseDate(value: string, rowNumber: number): string {
  const date = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(`Row ${rowNumber}: date must use YYYY-MM-DD.`);
  }
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error(`Row ${rowNumber}: ${date} is not a valid date.`);
  }
  return date;
}

function parseNumber(value: string, label: string, rowNumber: number, integer: boolean): number {
  const cleaned = value.trim().replace(/[$£€¥,\s]/g, "");
  if (!cleaned) return 0;
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) {
    throw new Error(`Row ${rowNumber}: ${label} must be a positive number or zero.`);
  }
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0 || (integer && !Number.isInteger(parsed))) {
    throw new Error(`Row ${rowNumber}: ${label} must be ${integer ? "a whole" : "a"} positive number or zero.`);
  }
  return parsed;
}

function identifierFromName(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "unnamed-product";
}

export function isSafeProductUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:")
      && !url.username
      && !url.password
      && value.length <= 2_048;
  } catch {
    return false;
  }
}

function parseProductUrl(value: string, rowNumber: number): string | undefined {
  const productUrl = value.trim();
  if (!productUrl) return undefined;
  if (!isSafeProductUrl(productUrl)) {
    throw new Error(`Row ${rowNumber}: product_url must be a complete HTTP(S) link without embedded credentials.`);
  }
  return new URL(productUrl).toString();
}

function valueAt(row: string[], columnIndexes: Map<string, number>, key: string): string {
  const index = columnIndexes.get(key);
  return index === undefined ? "" : row[index] ?? "";
}

function normalizeDataRow(row: string[], columnIndexes: Map<string, number>, rowNumber: number): NormalizedRow {
  const productName = valueAt(row, columnIndexes, "product_name").trim().slice(0, 200);
  if (!productName) throw new Error(`Row ${rowNumber}: product_name is required.`);

  const currencyValue = valueAt(row, columnIndexes, "currency").trim().toUpperCase();
  if (currencyValue && !/^[A-Z]{3}$/.test(currencyValue)) {
    throw new Error(`Row ${rowNumber}: currency must be a three-letter code such as USD.`);
  }

  const metric = (key: MetricColumn, integer = true) => parseNumber(
    valueAt(row, columnIndexes, key),
    key,
    rowNumber,
    integer,
  );
  const unitPrice = parseNumber(valueAt(row, columnIndexes, "unit_price"), "unit_price", rowNumber, false);
  const metrics: EvidenceMetrics = {
    impressions: metric("impressions"),
    views: metric("views"),
    clicks: metric("clicks"),
    addToCarts: metric("add_to_carts"),
    orders: metric("orders"),
    unitsSold: metric("units_sold"),
    grossSales: metric("gross_sales", false),
  };
  if ((unitPrice > 0 || metrics.grossSales > 0) && !currencyValue) {
    throw new Error(`Row ${rowNumber}: currency is required when price or sales is present.`);
  }
  if (metrics.impressions && metrics.views > metrics.impressions) {
    throw new Error(`Row ${rowNumber}: views cannot be greater than impressions.`);
  }
  if (metrics.views && metrics.clicks > metrics.views) {
    throw new Error(`Row ${rowNumber}: clicks cannot be greater than views.`);
  }
  if (metrics.clicks && metrics.addToCarts > metrics.clicks) {
    throw new Error(`Row ${rowNumber}: add_to_carts cannot be greater than clicks.`);
  }
  if (metrics.addToCarts && metrics.orders > metrics.addToCarts) {
    throw new Error(`Row ${rowNumber}: orders cannot be greater than add_to_carts.`);
  }
  if (metrics.orders && metrics.unitsSold && metrics.unitsSold < metrics.orders) {
    throw new Error(`Row ${rowNumber}: units_sold cannot be lower than orders.`);
  }

  const sku = valueAt(row, columnIndexes, "sku").trim().slice(0, 120) || undefined;
  const productId = valueAt(row, columnIndexes, "product_id").trim().slice(0, 120)
    || sku
    || identifierFromName(productName);

  return {
    date: parseDate(valueAt(row, columnIndexes, "date"), rowNumber),
    source: valueAt(row, columnIndexes, "source").trim().slice(0, 100) || "CSV upload",
    storeId: valueAt(row, columnIndexes, "store_id").trim().slice(0, 120) || "default-store",
    platform: valueAt(row, columnIndexes, "platform").trim().slice(0, 100) || "Unspecified",
    productId,
    productUrl: parseProductUrl(valueAt(row, columnIndexes, "product_url"), rowNumber),
    sku,
    productName,
    category: valueAt(row, columnIndexes, "category").trim().slice(0, 120) || undefined,
    currency: currencyValue,
    dataStatus: valueAt(row, columnIndexes, "data_status").trim().toLowerCase(),
    metrics,
  };
}

function statusFor(rows: NormalizedRow[]): EvidenceImportSummary["dataStatus"] {
  const syntheticRows = rows.filter((row) => ["demo", "sample", "synthetic"].includes(row.dataStatus)).length;
  if (syntheticRows === rows.length) return "synthetic";
  if (syntheticRows > 0) return "mixed";
  return "reported";
}

export function parseEvidenceCsv(csv: string, fileName = "business-evidence.csv", importedAt = new Date().toISOString()): EvidenceImportSummary {
  const csvRows = parseCsvRows(csv);
  const rawHeaders = csvRows[0];
  const removedSensitiveColumns: string[] = [];
  const ignoredColumns: string[] = [];
  const columnIndexes = new Map<string, number>();

  rawHeaders.forEach((rawHeader, index) => {
    const normalized = normalizeHeader(rawHeader);
    if (!normalized) throw new Error(`Column ${index + 1} needs a name.`);
    if (isSensitiveHeader(normalized)) {
      removedSensitiveColumns.push(rawHeader.trim());
      return;
    }
    const canonical = HEADER_ALIASES[normalized] ?? normalized;
    if (!KNOWN_COLUMNS.has(canonical)) {
      ignoredColumns.push(rawHeader.trim());
      return;
    }
    if (columnIndexes.has(canonical)) {
      throw new Error(`The CSV maps more than one column to ${canonical}. Keep only one of them.`);
    }
    columnIndexes.set(canonical, index);
  });

  if (!columnIndexes.has("date")) throw new Error("The CSV needs a date column.");
  if (!columnIndexes.has("product_name")) throw new Error("The CSV needs a product_name column.");
  if (!METRIC_COLUMNS.some((column) => columnIndexes.has(column))) {
    throw new Error(`The CSV needs at least one business metric: ${METRIC_COLUMNS.join(", ")}.`);
  }

  const expectedColumns = rawHeaders.length;
  const normalizedRows = csvRows.slice(1).map((row, index) => {
    const rowNumber = index + 2;
    if (row.length !== expectedColumns) {
      throw new Error(`Row ${rowNumber} has ${row.length} values; the header has ${expectedColumns}.`);
    }
    return normalizeDataRow(row, columnIndexes, rowNumber);
  });

  const deduplicated = new Map<string, NormalizedRow>();
  for (const row of normalizedRows) {
    const key = [row.source, row.storeId, row.platform, row.productId, row.date, row.currency].join("\u001f").toLowerCase();
    deduplicated.set(key, row);
  }
  const rows = [...deduplicated.values()];
  const totals = emptyMetrics();
  const salesByCurrency: Record<string, number> = {};
  const products = new Map<string, AggregateProduct>();
  const platforms = new Set<string>();
  const sources = new Set<string>();
  const currencies = new Set<string>();

  for (const row of rows) {
    addMetrics(totals, row.metrics);
    platforms.add(row.platform);
    sources.add(row.source);
    if (row.currency) {
      currencies.add(row.currency);
      salesByCurrency[row.currency] = (salesByCurrency[row.currency] ?? 0) + row.metrics.grossSales;
    }

    const productKey = `${row.productId}\u001f${row.currency}`.toLowerCase();
    const existing = products.get(productKey) ?? {
      productId: row.productId,
      productUrl: row.productUrl,
      sku: row.sku,
      name: row.productName,
      category: row.category,
      currency: row.currency,
      platforms: [],
      sources: [],
      metrics: emptyMetrics(),
      platformSet: new Set<string>(),
      sourceSet: new Set<string>(),
      periodMap: new Map<string, EvidenceMetrics>(),
    };
    existing.name = row.productName;
    existing.productUrl = row.productUrl ?? existing.productUrl;
    existing.sku = row.sku ?? existing.sku;
    existing.category = row.category ?? existing.category;
    existing.platformSet.add(row.platform);
    existing.sourceSet.add(row.source);
    addMetrics(existing.metrics, row.metrics);
    const period = existing.periodMap.get(row.date) ?? emptyMetrics();
    addMetrics(period, row.metrics);
    existing.periodMap.set(row.date, period);
    products.set(productKey, existing);
  }

  const duplicateRowsRemoved = normalizedRows.length - rows.length;
  const warnings: string[] = [];
  if (duplicateRowsRemoved > 0) warnings.push(`${duplicateRowsRemoved} duplicate row${duplicateRowsRemoved === 1 ? " was" : "s were"} replaced by the latest value.`);
  if (removedSensitiveColumns.length > 0) warnings.push(`Private customer columns were discarded: ${removedSensitiveColumns.join(", ")}.`);
  if (ignoredColumns.length > 0) warnings.push(`Unrecognized columns were ignored: ${ignoredColumns.join(", ")}.`);

  const dates = rows.map((row) => row.date).sort();
  const productSummaries = [...products.values()]
    .map(({ platformSet, sourceSet, periodMap, ...product }) => ({
      ...product,
      platforms: [...platformSet].sort(),
      sources: [...sourceSet].sort(),
      periods: [...periodMap.entries()].sort(([first], [second]) => first.localeCompare(second)).map(([date, metrics]) => ({ date, metrics })),
    }))
    .sort((a, b) => b.metrics.grossSales - a.metrics.grossSales || b.metrics.orders - a.metrics.orders || a.name.localeCompare(b.name));

  return {
    version: 1,
    fileName: fileName.slice(0, 240),
    importedAt,
    dataStatus: statusFor(rows),
    originalRowCount: normalizedRows.length,
    rowCount: rows.length,
    duplicateRowsRemoved,
    removedSensitiveColumns,
    ignoredColumns,
    dateRange: { start: dates[0], end: dates[dates.length - 1] },
    currencies: [...currencies].sort(),
    platforms: [...platforms].sort(),
    sources: [...sources].sort(),
    totals,
    salesByCurrency,
    products: productSummaries,
    warnings,
  };
}

export function isEvidenceImportSummary(value: unknown): value is EvidenceImportSummary {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<EvidenceImportSummary>;
  return candidate.version === 1
    && typeof candidate.fileName === "string"
    && typeof candidate.importedAt === "string"
    && typeof candidate.rowCount === "number"
    && Array.isArray(candidate.products)
    && candidate.products.every((product) => product
      && typeof product.name === "string"
      && typeof product.metrics === "object"
      && (product.productUrl === undefined || (typeof product.productUrl === "string" && isSafeProductUrl(product.productUrl))));
}
