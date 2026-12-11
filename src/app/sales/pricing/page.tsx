import CatalogueBrowser from '@/components/CatalogueBrowser';
import { requireRole } from '@/lib/auth';
import PricingReviewQueue, { type PricingReviewItem } from '@/components/PricingReviewQueue';
import { catalogueItems, pricingWorkbook } from '@/lib/pricing';

export default async function PricingPage() {
  await requireRole(['sales_rep']);
  const reviewItems: PricingReviewItem[] = pricingWorkbook.ambiguities.map((item) => ({
    ...item,
    reviewType: 'source_value' as const,
    products: catalogueItems
      .filter(
        (product) =>
          product.source.sheet === item.sheet &&
          product.source.row === item.row &&
          Boolean(product.source.cells[item.column]),
      )
      .map((product) => product.name),
  }));
  reviewItems.push(
    ...pricingWorkbook.pricingContextRows.map((item) => ({
      ...item,
      column: item.cell.replace(/\d+$/, ''),
      reviewType: 'context_note' as const,
      products: catalogueItems
        .filter(
          (product) =>
            product.source.sheet === item.sheet &&
            product.source.contextNotes.some(
              (note) => note.row === item.row && Boolean(note.cells[item.cell.replace(/\d+$/, '')]),
            ),
        )
        .map((product) => product.name),
    })),
  );
  return (
    <div className="space-y-5">
      <section className="ttg-catalogue-source-note">
        <p className="ttg-eyebrow">VERIFIED SOURCE · {pricingWorkbook.sheets.length} WORKSHEETS</p>
        <p className="mt-2 text-sm text-blue-50">
          {pricingWorkbook.sourceFile} · {pricingWorkbook.catalogue.length} source-backed offers. Every
          worksheet row has an audit classification. Wholesale cost, agent commission, and ambiguous
          references stay separate from the approved customer selling price.
        </p>
      </section>
      <PricingReviewQueue items={reviewItems} />
      <CatalogueBrowser />
    </div>
  );
}
