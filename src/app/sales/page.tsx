import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { formatTime, greeting, todayRangeSast } from '@/lib/dates';
import StatusBadge from '@/components/StatusBadge';
import DataLoadError from '@/components/DataLoadError';

type Quote = {
  id: string;
  quotation_no: string;
  status: string;
  created_at: string;
  customers: { company_name: string } | null;
  quotation_items: {
    monthly_amount: number | null;
    once_off_amount: number | null;
    quantity: number;
  }[];
};

const money = (value: number) => `R ${value.toFixed(2)}`;

export default async function SalesHome() {
  const { supabase, profile } = await requireRole(['sales_rep']);
  const { start, end } = todayRangeSast();
  const [tasks, appts, quotes, applications] = await Promise.all([
    supabase.from('tasks').select('id', { count: 'exact', head: true }).in('status', ['open', 'in_progress']),
    supabase
      .from('appointments')
      .select('id, title, starts_at, customers(company_name)')
      .gte('starts_at', start)
      .lt('starts_at', end)
      .order('starts_at'),
    supabase
      .from('quotations')
      .select(
        'id, quotation_no, status, created_at, customers(company_name), quotation_items(monthly_amount, once_off_amount, quantity)',
        { count: 'exact' }
      )
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('applications')
      .select('id', { count: 'exact', head: true })
      .in('status', ['draft', 'info_required'])
  ]);
  const recent = (quotes.data ?? []) as unknown as Quote[];
  const first = profile.full_name.split(' ')[0];
  const error = tasks.error || appts.error || quotes.error || applications.error;

  return (
    <div className="space-y-6">
      <section className="ttg-dashboard-hero">
        <div className="ttg-dashboard-hero-copy">
        <p className="ttg-eyebrow">TTG BUSINESS · SALES COMMAND</p>
        <h1 className="text-2xl font-semibold">{greeting()}, {first}</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100">
          Your live pipeline, customer follow-ups, and next actions—together in one workspace.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/sales/new" className="btn-primary bg-white text-navy-900 hover:bg-blue-50">
            Capture a customer
          </Link>
          <Link href="/sales/quotes/new" className="ttg-hero-secondary">
            Build a quotation
          </Link>
        </div>
        </div>
        <div className="ttg-dashboard-orbit" aria-hidden="true">
        <div className="ttg-orbit-ring ttg-orbit-ring-outer" />
        <div className="ttg-orbit-ring ttg-orbit-ring-inner" />
        <div className="ttg-orbit-core">TTG</div>
        <span className="ttg-orbit-node ttg-orbit-node-one" />
        <span className="ttg-orbit-node ttg-orbit-node-two" />
        <span className="ttg-orbit-node ttg-orbit-node-three" />
        </div>
      </section>
      {error && (
        <DataLoadError title="Dashboard data unavailable" error={error} retryHref="/sales" />
      )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link href="/sales/new" className="ttg-action-card">
            <span className="ttg-metric-icon" aria-hidden>＋</span>
            <span className="mt-2 font-semibold">New Customer</span>
            <span className="text-xs text-slate-500">Capture a lead and contact</span>
          </Link>
          <Link href="/sales/quotes/new" className="ttg-action-card">
            <span className="ttg-metric-icon" aria-hidden>↗</span>
            <span className="mt-2 font-semibold">New Quotation</span>
            <span className="text-xs text-slate-500">Price from the workbook catalogue</span>
          </Link>
          <Link href="/sales/tasks" className="ttg-metric-card">
            <span className="ttg-metric-label">Open tasks</span>
            <span className="ttg-metric-number">{tasks.error ? '—' : tasks.count ?? 0}</span>
            <span className="ttg-metric-note">
              {tasks.error ? 'Task table unavailable · see setup status' : 'Personal follow-ups'}
            </span>
            <span
              className="ttg-metric-spark"
              style={{ '--metric': `${Math.min(100, (tasks.count ?? 0) * 12)}%` } as React.CSSProperties}
            />
          </Link>
          <Link href="/sales/applications" className="ttg-metric-card ttg-metric-card-cyan">
            <span className="ttg-metric-label">Needs attention</span>
            <span className="ttg-metric-number">
              {applications.error ? '—' : applications.count ?? 0}
            </span>
            <span className="ttg-metric-note">
              {applications.error ? 'Application data unavailable' : 'Applications to progress'}
            </span>
            <span
              className="ttg-metric-spark"
              style={{ '--metric': `${Math.min(100, (applications.count ?? 0) * 12)}%` } as React.CSSProperties}
            />
          </Link>
        </div>
        <section className="ttg-pipeline-strip" aria-label="Sales activity overview">
          <div>
            <span className="ttg-pipeline-dot" />
            <span>Recent quotations</span>
            <strong>{quotes.error ? '—' : quotes.count ?? 0}</strong>
          </div>
          <div>
            <span className="ttg-pipeline-dot ttg-pipeline-dot-cyan" />
            <span>Appointments today</span>
            <strong>{appts.error ? '—' : appts.data?.length ?? 0}</strong>
          </div>
          <div className="ttg-pipeline-visual" aria-hidden="true">
            {[28, 54, 38, 72, 49, 88, 63, 100].map((height, index) => (
              <span key={index} style={{ height: `${height}%` }} />
            ))}
          </div>
        </section>
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="panel">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Today’s Appointments</h2>
              <Link href="/sales/appointments" className="text-sm text-brand">
                Manage appointments
              </Link>
            </div>
            {appts.error ? (
              <p className="text-sm text-amber-900">
                Appointment records could not be loaded. Retry the dashboard or check setup status.
              </p>
            ) : (appts.data ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">No appointments today.</p>
            ) : (
              <ul className="divide-y text-sm">
                {appts.data!.map((appointment) => {
                  const customer = Array.isArray(appointment.customers)
                    ? appointment.customers[0]
                    : appointment.customers;
                  return (
                    <li key={appointment.id} className="flex gap-4 py-2">
                      <span className="w-14 shrink-0 text-slate-500">
                        {formatTime(appointment.starts_at)}
                      </span>
                      <span>
                        <span className="font-medium">{appointment.title}</span>
                        {customer && (
                          <span className="ml-2 text-slate-500">· {customer.company_name}</span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section className="panel">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Recent Quotations</h2>
              <Link href="/sales/quotes" className="text-sm text-brand">
                View quotations
              </Link>
            </div>
            {quotes.error ? (
              <p className="text-sm text-amber-900">
                Quotations are not available from the live database yet. Check setup status for the
                exact schema checks.
              </p>
            ) : recent.length === 0 ? (
              <p className="text-sm text-slate-500">No quotations yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {recent.map((quote) => {
                  const monthly = quote.quotation_items.reduce(
                    (sum, item) => sum + Number(item.monthly_amount ?? 0) * item.quantity,
                    0
                  );
                  const onceOff = quote.quotation_items.reduce(
                    (sum, item) => sum + Number(item.once_off_amount ?? 0) * item.quantity,
                    0
                  );
                  return (
                    <li key={quote.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                      <div>
                        <p className="font-medium">
                          {quote.quotation_no} · {quote.customers?.company_name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {money(monthly)}/month · {money(onceOff)} once-off
                        </p>
                      </div>
                      <StatusBadge status={quote.status} />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
    </div>
  );
}
