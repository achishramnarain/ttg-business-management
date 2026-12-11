import { requireRole } from '@/lib/auth';

export default async function AdminPage() {
  const { supabase } = await requireRole(['administrator']);
  const [customers, quotations, applications, installations, billing, activity] = await Promise.all([
    supabase.from('customers').select('id', { count: 'exact', head: true }),
    supabase.from('quotations').select('id', { count: 'exact', head: true }),
    supabase.from('applications').select('id', { count: 'exact', head: true }),
    supabase.from('installation_jobs').select('id', { count: 'exact', head: true }),
    supabase.from('billing_records').select('id', { count: 'exact', head: true }),
    supabase
      .from('activity_logs')
      .select('id, action, application_id, detail, created_at')
      .order('created_at', { ascending: false })
      .limit(15)
  ]);
  const error =
    customers.error ||
    quotations.error ||
    applications.error ||
    installations.error ||
    billing.error ||
    activity.error;
  const metrics = [
    ['Customers', customers.count],
    ['Quotations', quotations.count],
    ['Applications', applications.count],
    ['Installation jobs', installations.count],
    ['Billing activations', billing.count]
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">TTG administration</h1>
        <p className="text-sm text-slate-600">Business activity and workflow oversight.</p>
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          Administration metrics could not be fully loaded.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {metrics.map(([label, count]) => (
          <div key={label} className="panel">
            <p className="text-2xl font-semibold text-brand">{count ?? '—'}</p>
            <p className="text-sm text-slate-600">{label}</p>
          </div>
        ))}
      </div>
      <section className="panel">
        <h2 className="mb-3 font-semibold">Recent workflow activity</h2>
        {(activity.data ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">No workflow activity has been recorded.</p>
        ) : (
          <ol className="divide-y">
            {(activity.data ?? []).map((entry) => (
              <li key={entry.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                <span>
                  <span className="font-medium">{entry.action.replaceAll('_', ' ')}</span>
                  {entry.application_id && (
                    <span className="text-slate-500"> · Application {entry.application_id}</span>
                  )}
                  {entry.detail && (
                    <span className="block text-xs text-slate-500">{JSON.stringify(entry.detail)}</span>
                  )}
                </span>
                <time className="text-xs text-slate-500">
                  {new Date(entry.created_at).toLocaleString()}
                </time>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
