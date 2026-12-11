import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import StatusBadge from '@/components/StatusBadge';
import { formatContractTerm } from '@/lib/quotations';
import DataLoadError from '@/components/DataLoadError';

type Quotation = {
  id: string;
  quotation_no: string;
  status: string;
  created_at: string;
  contract_term_months: number;
  customers: { company_name: string } | null;
  quotation_items: {
    description: string;
    quantity: number;
    monthly_amount: number | null;
    once_off_amount: number | null;
    source_sheet: string;
    source_row: number;
    source_price_label: string | null;
    source_price_cell: string | null;
  }[];
};

const money = (value: number) => `R ${value.toFixed(2)}`;

export default async function QuotesPage({
  searchParams
}: {
  searchParams: { q?: string; status?: string };
}) {
  const { supabase } = await requireRole(['sales_rep']);
  const search = (searchParams.q ?? '').trim().replace(/[%,()]/g, '');
  const status = ['draft', 'sent', 'accepted', 'rejected', 'converted', 'expired'].includes(
    searchParams.status ?? ''
  )
    ? searchParams.status
    : '';
  let query = supabase
    .from('quotations')
    .select(
      'id, quotation_no, status, created_at, contract_term_months, customers(company_name), quotation_items(description, quantity, monthly_amount, once_off_amount, source_sheet, source_row, source_price_label, source_price_cell)'
    )
    .order('created_at', { ascending: false });
  if (search) query = query.ilike('quotation_no', `%${search}%`);
  if (status) query = query.eq('status', status);
  const { data, error } = await query;
  const rows = (data ?? []) as unknown as Quotation[];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Quotations</h1>
          <p className="text-sm text-slate-600">Commercial offers linked to customer applications.</p>
        </div>
        <Link href="/sales/quotes/new" className="btn-primary">
          New quotation
        </Link>
      </div>
      <form className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem_auto]">
        <input
          name="q"
          defaultValue={searchParams.q}
          placeholder="Search quotation number"
          className="field"
          aria-label="Search quotations"
        />
        <select name="status" defaultValue={status} className="field" aria-label="Filter by status">
          <option value="">All statuses</option>
          {['draft', 'sent', 'accepted', 'rejected', 'converted', 'expired'].map((value) => (
            <option key={value} value={value}>
              {value.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
        <button className="btn-secondary">Filter</button>
      </form>
      {error ? (
        <DataLoadError title="Quotation data unavailable" error={error} retryHref="/sales/quotes" />
      ) : rows.length === 0 ? (
        <div className="panel text-sm text-slate-500">No quotations match these filters.</div>
      ) : (
        <div className="space-y-3">
          {rows.map((quote) => {
            const monthly = quote.quotation_items.reduce(
              (sum, item) => sum + Number(item.monthly_amount ?? 0) * item.quantity,
              0
            );
            const onceOff = quote.quotation_items.reduce(
              (sum, item) => sum + Number(item.once_off_amount ?? 0) * item.quantity,
              0
            );
            return (
              <article key={quote.id} className="panel space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{quote.quotation_no}</p>
                    <p className="text-sm text-slate-600">{quote.customers?.company_name}</p>
                    <p className="text-xs text-slate-500">
                      {new Date(quote.created_at).toLocaleDateString()} ·{' '}
                      {formatContractTerm(quote.contract_term_months)}
                    </p>
                  </div>
                  <div className="text-right">
                    <StatusBadge status={quote.status} />
                    <p className="mt-2 text-sm font-medium">{money(monthly)}/month</p>
                    <p className="text-xs text-slate-500">{money(onceOff)} once-off</p>
                  </div>
                </div>
                <ul className="divide-y border-t text-sm">
                  {quote.quotation_items.map((item, index) => (
                    <li key={`${quote.id}-${index}`} className="flex flex-wrap justify-between gap-2 py-2">
                      <span>
                        {item.description} × {item.quantity}
                        <span className="block text-xs text-slate-500">
                          Source: {item.source_sheet}, row {item.source_row}
                          {item.source_price_label ? ` · ${item.source_price_label}` : ''}
                          {item.source_price_cell ? ` · ${item.source_price_cell}` : ''}
                        </span>
                      </span>
                      <span className="text-slate-600">
                        {item.monthly_amount === null ? '—' : money(Number(item.monthly_amount))}/mo ·{' '}
                        {item.once_off_amount === null
                          ? '—'
                          : money(Number(item.once_off_amount)) + ' once-off'}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
