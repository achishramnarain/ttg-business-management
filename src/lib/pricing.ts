import importedWorkbook from '@/data/pricing-workbook.json';

export type WorkbookValue = string | number | boolean | null;

export interface WorkbookCell {
  address: string;
  value: WorkbookValue;
  rawValue: WorkbookValue;
  rawWorkbookValue: string | null;
  formula: string | null;
  cellType: string;
  styleIndex: number | null;
}

export interface CataloguePrice {
  label: string;
  kind: 'monthly' | 'once_off' | 'cash' | 'contract_term' | 'commission' | 'reference';
  cell: string;
  value: WorkbookValue;
  rawValue: WorkbookValue;
  formula: string | null;
  amount: number | null;
  classification: 'retail' | 'wholesale_partner_cost' | 'commission' | 'ambiguous';
  reviewReason: string | null;
  quotableReference: boolean;
}

export interface CatalogueItem {
  id: string;
  name: string;
  category: string;
  service: string;
  source: {
    sheet: string;
    row: number;
    sectionHeading: string;
    cells: Record<string, WorkbookCell>;
    contextNotes: { row: number; cells: Record<string, WorkbookCell> }[];
  };
  attributes: Record<string, string>;
  prices: CataloguePrice[];
  priceClass: string;
}

export interface PricingAmbiguity {
  sheet: string;
  row: number;
  column: string;
  cell: string;
  value: string;
  reason: string;
}

export interface PricingWorkbook {
  sourceFile: string;
  sheets: {
    name: string;
    dimension: string | null;
    mergedRanges: string[];
    rows: { row: number; cells: Record<string, WorkbookCell> }[];
    rowsByNumber: Record<string, { row: number; cells: Record<string, WorkbookCell> }>;
  }[];
  catalogue: CatalogueItem[];
  ambiguities: PricingAmbiguity[];
  rowAudit: {
    sheet: string;
    row: number;
    disposition: 'catalogue_offer' | 'table_header' | 'section_or_title' | 'pricing_context' | 'context_note';
    offerIds: string[];
    sourceCells: string[];
  }[];
  unmappedPriceRows: {
    sheet: string;
    row: number;
    cell: string;
    value: string;
    reason: string;
  }[];
  pricingContextRows: {
    sheet: string;
    row: number;
    cell: string;
    value: string;
    reason: string;
  }[];
}

export const pricingWorkbook = importedWorkbook as unknown as PricingWorkbook;
export const catalogueItems = pricingWorkbook.catalogue;
export const pricingCategories = Array.from(new Set(catalogueItems.map((item) => item.category)));

export function getCatalogText(item: CatalogueItem): string {
  return [
    item.name,
    item.category,
    item.service,
    item.source.sectionHeading,
    item.source.sheet,
    ...Object.values(item.attributes),
    ...item.prices.flatMap((price) => [
      price.label,
      String(price.value ?? ''),
      price.rawValue ?? '',
      price.reviewReason ?? '',
    ]),
  ]
    .join(' ')
    .toLocaleLowerCase();
}

export function getSourcePrice(item: CatalogueItem, cell: string): CataloguePrice | undefined {
  return item.prices.find((price) => price.cell === cell);
}
