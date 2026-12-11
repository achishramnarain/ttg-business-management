import Link from 'next/link';
import { redirect } from 'next/navigation';
import QuotationBuilder from '@/components/QuotationBuilder';
import { requireRole } from '@/lib/auth';
import { catalogueItems } from '@/lib/pricing';
import type { QuotationLine } from '@/components/ProductCatalogue';

const defaultLines = (raw: string | undefined): QuotationLine[] => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const products = new Map(catalogueItems.map((product) => [product.id, product]));
    return parsed.flatMap((item): QuotationLine[] => {
      if (!item || typeof item !== 'object') return [];
      const line = item as Partial<QuotationLine>;
      const product = products.get(String(line.catalogueId ?? ''));
      const price = product?.prices.find((reference) => reference.cell === line.sourcePriceCell);
      if (
        !product ||
        !price ||
        !Number.isInteger(line.quantity) ||
        Number(line.quantity) < 1 ||
        Number(line.quantity) > 1000
      ) return [];
      return [{
        catalogueId: product.id,
        sourcePriceCell: price.cell,
        description: product.name,
        quantity: Number(line.quantity),
        monthlyAmount: String(line.monthlyAmount ?? ''),
        onceOffAmount: String(line.onceOffAmount ?? ''),
      }];
    });
  } catch {
    return [];
  }
};

function amount(value: string): number | null {
  if (!value.trim()) return null;
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(value)) throw new Error('Invalid price');
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error('Invalid price');
  return parsed;
}

export default async function NewQuotePage({
  searchParams
}: {
  searchParams: { error?: string; customer?: string; items?: string };
}) {
  const { supabase } = await requireRole(['sales_rep']);
  const { data, error: customerError } = await supabase
    .from('customers')
    .select('id, customer_no, company_name, industry')
    .order('company_name');
  if (customerError) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">New quotation</h1>
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          Customers could not be loaded. Please reload this page.
        </p>
      </div>
    );
  }
  const customers = data ?? [];
  async function create(formData: FormData) {
    'use server';
    const { supabase, profile } = await requireRole(['sales_rep']);
    const errorPage = (message: string): never =>
      redirect(`/sales/quotes/new?error=${encodeURIComponent(message)}`);
    const customerId = String(formData.get('customer_id') ?? '');
    const term = Number(formData.get('contract_term_months'));
    const notes = String(formData.get('notes') ?? '').trim();
    let items: QuotationLine[] = [];
    try {
      const rawItems = String(formData.get('items_json') ?? '');
      if (rawItems.length > 100_000) return errorPage('Quotation selection is too large.');
      const parsed = JSON.parse(rawItems) as unknown;
      if (!Array.isArray(parsed)) return errorPage('Quotation line items could not be read.');
      if (
        parsed.some(
          (line) =>
            !line ||
            typeof line !== 'object' ||
            typeof line.catalogueId !== 'string' ||
            typeof line.sourcePriceCell !== 'string' ||
            typeof line.monthlyAmount !== 'string' ||
            typeof line.onceOffAmount !== 'string' ||
            !Number.isInteger(line.quantity)
        )
      ) return errorPage('A quotation line item is invalid.');
      items = parsed as QuotationLine[];
    } catch {
      return errorPage('Quotation line items could not be read.');
    }
    if (![0, 12, 24, 36, 60].includes(term)) return errorPage('Choose a supported contract term.');
    if (notes.length > 2000) return errorPage('Quotation notes are too long.');
    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
      return errorPage('Add between 1 and 50 quotation items.');
    }
    const customer = await supabase
      .from('customers')
      .select('id')
      .eq('id', customerId)
      .maybeSingle();
    if (customer.error || !customer.data) return errorPage('Select an accessible customer.');

    const productsById = new Map(catalogueItems.map((product) => [product.id, product]));
    let quotationItems: {
      description: string;
      source_sheet: string;
      source_row: number;
      source_values: Record<string, unknown>;
      source_formulas: Record<string, string>;
      source_price_cell: string;
      source_price_label: string;
      source_price_value: string | number | boolean | null;
      monthly_amount: number | null;
      once_off_amount: number | null;
      quantity: number;
      sort_order: number;
    }[] = [];
    try {
      quotationItems = items.map((item, index) => {
        const source = productsById.get(item.catalogueId);
        const quantity = Number(item.quantity);
        const monthly = amount(String(item.monthlyAmount ?? ''));
        const onceOff = amount(String(item.onceOffAmount ?? ''));
        const sourcePrice = source?.prices.find(
          (price) =>
            price.cell === item.sourcePriceCell &&
            price.kind !== 'commission' &&
            price.kind !== 'contract_term'
        );
        if (!source || !sourcePrice) throw new Error('A quotation product or source price is invalid');
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
          throw new Error('A quotation quantity is invalid');
        }
        if (monthly === null && onceOff === null) {
          throw new Error('Enter a monthly or once-off sell price for every item');
        }
        return {
          description: source.name,
          source_sheet: source.source.sheet,
          source_row: source.source.row,
          source_values: source.source.cells,
          source_formulas: Object.fromEntries(
            Object.entries(source.source.cells)
              .filter(([, cell]) => cell.formula)
              .map(([column, cell]) => [column, cell.formula ?? ''])
          ),
          source_price_cell: sourcePrice.cell,
          source_price_label: sourcePrice.label,
          source_price_value:
            typeof sourcePrice.value === 'string' ||
            typeof sourcePrice.value === 'number' ||
            typeof sourcePrice.value === 'boolean'
              ? sourcePrice.value
              : null,
          monthly_amount: monthly,
          once_off_amount: onceOff,
          quantity,
          sort_order: index
        };
      });
    } catch (validationError) {
      const message =
        validationError instanceof Error ? validationError.message : 'Quotation item validation failed.';
      return errorPage(message);
    }

    const quotation = await supabase
      .from('quotations')
      .insert({
        customer_id: customerId,
        sales_rep_id: profile.id,
        contract_term_months: term,
        notes: notes || null
      })
      .select('id')
      .single();
    if (quotation.error || !quotation.data) return errorPage('The quotation could not be saved.');
    const quotationData = quotation.data;

    const insertedItems = await supabase.from('quotation_items').insert(
      quotationItems.map((item) => ({ ...item, quotation_id: quotationData.id }))
    );
    if (insertedItems.error) {
      await supabase.from('quotations').delete().eq('id', quotationData.id);
      return errorPage('The quotation items could not be saved. No application was started.');
    }

    const application = await supabase
      .from('applications')
      .insert({
        customer_id: customerId,
        sales_rep_id: profile.id,
        quotation_id: quotationData.id,
        contract_term_months: term
      })
      .select('id')
      .single();
    if (application.error || !application.data) {
      await supabase.from('quotations').delete().eq('id', quotationData.id);
      return errorPage('The application could not be started. The draft quotation was removed.');
    }
    redirect(`/sales/${application.data.id}/documents`);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">New quotation</h1>
        <p className="text-sm text-slate-600">
          Choose an existing customer, select products or services from the imported TTG workbook,
          and enter the approved customer sell prices. Saving starts a linked application.
        </p>
      </div>
      {searchParams.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          {searchParams.error}
        </p>
      )}
      {customers.length === 0 ? (
        <div className="panel space-y-3">
          <p className="text-sm text-slate-600">
            Add a customer before creating a quotation.
          </p>
          <Link href="/sales/new" className="btn-primary">
            Create customer
          </Link>
        </div>
      ) : (
        <QuotationBuilder customers={customers}
          initialItems={defaultLines(searchParams.items)} action={create}
          defaultCustomerId={searchParams.customer} />
      )}
    </div>
  );
}
