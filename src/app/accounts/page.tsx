import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import StatusBadge from '@/components/StatusBadge';
import { formatContractTerm } from '@/lib/quotations';

type BillingApplication = {
  id: string;
  application_no: string;
  status: string;
  contract_term_months: number;
  customers: { company_name: string } | null;
  quotations: {
    quotation_items: { description: string; quantity: number; monthly_amount: number | null }[];
  } | null;
  billing_records: {
    monthly_amount: number;
    billing_start_date: string;
    method: string;
    external_reference: string | null;
  }[];
};

export default async function AccountsPage({
  searchParams
}: {
  searchParams: { error?: string; notice?: string };
}) {
  const { supabase } = await requireRole(['accounts_officer']);
  const { data, error } = await supabase
    .from('applications')
    .select(
      'id, application_no, status, contract_term_months, customers(company_name), quotations(quotation_items(description, quantity, monthly_amount)), billing_records(monthly_amount, billing_start_date, method, external_reference)'
    )
    .in('status', ['installed', 'billing_active'])
    .order('created_at', { ascending: false });
  const applications = (data ?? []) as unknown as BillingApplication[];

  async function activate(formData: FormData) {
    'use server';
    const { supabase } = await requireRole(['accounts_officer']);
    const appId = String(formData.get('application_id') ?? '');
    const startDate = String(formData.get('billing_start_date') ?? '');
    const method = String(formData.get('method') ?? '');
    const reference = String(formData.get('external_reference') ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      redirect('/accounts?error=Choose+a+valid+billing+start+date');
    }
    if (!['manual', 'smartedge_manual_export'].includes(method) || reference.length > 200) {
      redirect('/accounts?error=Choose+a+supported+billing+method+and+valid+reference');
    }
    const result = await supabase.rpc('activate_billing', {
      p_app: appId,
      p_start: startDate,
      p_method: method,
      p_ref: reference || null
    });
    if (result.error) redirect(`/accounts?error=${encodeURIComponent(result.error.message)}`);
    redirect('/accounts?notice=activated');
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Billing readiness</h1>
        <p className="text-sm text-slate-600">
          Only credit-approved, completed installations can be activated for billing.
        </p>
      </div>
      {searchParams.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">{searchParams.error}</p>
      )}
      {searchParams.notice && (
        <p className="rounded-lg bg-green-50 p-3 text-sm text-ok">
          Billing activation recorded. SmartEdge API activation remains an external integration.
        </p>
      )}
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          Billing applications could not be loaded.
        </p>
      ) : applications.length === 0 ? (
        <div className="panel text-sm text-slate-500">
          No completed installations are ready for billing.
        </div>
      ) : (
        applications.map((application) => {
          const monthly = (application.quotations?.quotation_items ?? []).reduce(
            (sum, item) => sum + Number(item.monthly_amount ?? 0) * item.quantity,
            0
          );
          const record = application.billing_records[0];
          return (
            <article key={application.id} className="panel space-y-4">
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-slate-500">{application.application_no}</p>
                  <h2 className="text-lg font-semibold">{application.customers?.company_name}</h2>
                  <p className="text-sm text-slate-600">
                    {formatContractTerm(application.contract_term_months)} · R {monthly.toFixed(2)}/month
                  </p>
                </div>
                <StatusBadge status={application.status} />
              </header>
              <ul className="divide-y border-y text-sm">
                {(application.quotations?.quotation_items ?? []).map((item, index) => (
                  <li key={`${application.id}-${index}`} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>{item.description} × {item.quantity}</span>
                    <span>{item.monthly_amount === null ? '—' : `R ${Number(item.monthly_amount).toFixed(2)}`}/month</span>
                  </li>
                ))}
              </ul>
              {record ? (
                <p className="text-sm text-green-800">
                  Activated {record.billing_start_date} via {record.method.replaceAll('_', ' ')}
                  {record.external_reference ? ` · ${record.external_reference}` : ''}
                </p>
              ) : (
                <form action={activate} className="grid gap-3 md:grid-cols-3">
                  <input type="hidden" name="application_id" value={application.id} />
                  <div>
                    <label className="label" htmlFor={`start-${application.id}`}>Billing start date</label>
                    <input
                      id={`start-${application.id}`}
                      type="date"
                      name="billing_start_date"
                      className="field"
                      required
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor={`method-${application.id}`}>Activation method</label>
                    <select id={`method-${application.id}`} name="method" className="field" required>
                      <option value="manual">Manual activation</option>
                      <option value="smartedge_manual_export">SmartEdge manual export</option>
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor={`reference-${application.id}`}>External reference</label>
                    <input id={`reference-${application.id}`} name="external_reference" className="field" maxLength={200} />
                  </div>
                  <div className="md:col-span-3">
                    <button className="btn-primary">Activate billing readiness</button>
                  </div>
                </form>
              )}
            </article>
          );
        })
      )}
    </div>
  );
}
