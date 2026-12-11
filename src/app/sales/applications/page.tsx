import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import StatusBadge from '@/components/StatusBadge';
import DataLoadError from '@/components/DataLoadError';

const STAGES = [
  ['draft', 'Quotation docs'],
  ['awaiting_signature', 'Signature'],
  ['pending_credit', 'Credit queue'],
  ['approved', 'Approved'],
  ['scheduled', 'Scheduled'],
  ['in_progress', 'Installation'],
  ['installed', 'Signed off'],
  ['billing_active', 'Billing active']
] as const;

type Application = {
  id: string;
  application_no: string;
  status: string;
  created_at: string;
  customers: { company_name: string } | null;
  quotations: { quotation_no: string } | null;
};

export default async function ApplicationTrackingPage({
  searchParams
}: {
  searchParams: { q?: string; status?: string };
}) {
  const { supabase } = await requireRole(['sales_rep']);
  const search = (searchParams.q ?? '').trim().replace(/[%,()]/g, '');
  const status = [
    'draft',
    'awaiting_signature',
    'pending_credit',
    'under_review',
    'info_required',
    'approved',
    'rejected',
    'scheduled',
    'in_progress',
    'installed',
    'billing_active'
  ].includes(searchParams.status ?? '')
    ? searchParams.status
    : '';
  const buildQuery = (includeQuotation: boolean) => {
    let query = supabase
      .from('applications')
      .select(
        includeQuotation
          ? 'id, application_no, status, created_at, customers(company_name), quotations(quotation_no)'
          : 'id, application_no, status, created_at, customers(company_name)',
      )
      .order('created_at', { ascending: false });
    if (search) query = query.ilike('application_no', `%${search}%`);
    if (status) query = query.eq('status', status);
    return query;
  };
  let relationUnavailable = false;
  let result = await buildQuery(true);
  if (result.error?.code === 'PGRST200') {
    relationUnavailable = true;
    result = await buildQuery(false);
  }
  const { data, error } = result;
  const rows = (data ?? []) as unknown as Application[];
  const position = (value: string) => {
    if (value === 'under_review') return 2;
    if (value === 'info_required') return 1;
    if (value === 'rejected') return -1;
    return STAGES.findIndex(([key]) => key === value);
  };
  const linkFor = (app: Application) =>
    app.status === 'awaiting_signature'
      ? `/sales/${app.id}/agreement`
      : ['draft', 'info_required'].includes(app.status)
        ? `/sales/${app.id}/documents`
        : null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Application tracking</h1>
        <p className="text-sm text-slate-600">
          Follow every quotation-backed application from documentation through billing readiness.
        </p>
      </div>
      {relationUnavailable && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          Applications are loaded, but quotation links are unavailable in the live API. Check the
          0004 migration and cache details on the <Link href="/setup" className="underline">setup status</Link> page.
        </p>
      )}
      <form className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem_auto]">
        <input
          name="q"
          defaultValue={searchParams.q}
          placeholder="Search application number"
          className="field"
          aria-label="Search applications"
        />
        <select name="status" defaultValue={status} className="field" aria-label="Filter by status">
          <option value="">All statuses</option>
          {[
            'draft',
            'awaiting_signature',
            'pending_credit',
            'under_review',
            'info_required',
            'approved',
            'rejected',
            'scheduled',
            'in_progress',
            'installed',
            'billing_active'
          ].map((value) => (
            <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>
          ))}
        </select>
        <button className="btn-secondary">Filter</button>
      </form>
      {error ? (
        <DataLoadError
          title="Application data unavailable"
          error={error}
          retryHref="/sales/applications"
        />
      ) : rows.length === 0 ? (
        <div className="panel text-sm text-slate-500">
          No applications match these filters. Start from a customer quotation when ready.
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((application) => {
            const current = position(application.status);
            return (
              <article key={application.id} className="panel space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      {application.application_no} · {application.customers?.company_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {application.quotations?.quotation_no ?? 'Legacy application'} ·{' '}
                      {new Date(application.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <StatusBadge status={application.status} />
                </div>
                <ol className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 lg:grid-cols-8">
                  {STAGES.map(([key, label], index) => (
                    <li
                      key={key}
                      className={`rounded-full px-3 py-1 text-center ${
                        application.status === 'rejected'
                          ? 'bg-slate-100 text-slate-400'
                          : index < current
                            ? 'bg-green-100 text-green-800'
                            : index === current
                              ? 'bg-brand text-white'
                              : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {label}
                    </li>
                  ))}
                </ol>
                {linkFor(application) && (
                  <Link href={linkFor(application)!} className="btn-secondary">
                    {application.status === 'awaiting_signature' ? 'Open agreement' : 'Continue application'}
                  </Link>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
