import type { CollectionDirection } from "@/lib/director/types";
import type { EvidenceImportSummary } from "@/lib/import/csv";

export interface CollectionHistoryItem {
  id: string;
  collectionTitle: string;
  productNames: string[];
  productCount: number;
  dateRange: { start: string; end: string };
  dataStatus: EvidenceImportSummary["dataStatus"];
  model: string;
  createdAt: string;
  lastOpenedAt: string;
  reuseCount: number;
}

export interface CollectionHistoryDetail {
  id: string;
  summary: EvidenceImportSummary;
  direction: CollectionDirection;
  warning?: string;
}

export interface CollectionHistoryResponse {
  collections: CollectionHistoryItem[];
}
