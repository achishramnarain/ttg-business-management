import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import StatusBadge from '@/components/StatusBadge';
import { formatContractTerm } from '@/lib/quotations';

type ReviewApplication = {
  id: string;
  application_no: string;
  status: string;
  created_at: string;
  customers: { company_name: string; registration_number: string; physical_address: string } | null;
  quotations: {
    quotation_no: string;
    contract_term_months: number;
    quotation_items: {
      description: string;
      quantity: number;
      monthly_amount: number | null;
      once_off_amount: number | null;
    }[];
  } | null;
};

export default async function CreditReviewPage({
  searchParams
}: {
  searchParams: { error?: string; notice?: string };
}) {
  const { supabase } = await requireRole(['credit_officer']);
  const { data, error } = await supabase
    .from('applications')
    .select(
      'id, application_no, status, created_at, customers(company_name, registration_number, physical_address), quotations(quotation_no, contract_term_months, quotation_items(description, quantity, monthly_amount, once_off_amount))'
    )
    .in('status', ['pending_credit', 'under_review'])
    .order('created_at', { ascending: true });
  const applications = (data ?? []) as unknown as ReviewApplication[];

  async function startReview(formData: FormData) {
    'use server';
    const { supabase } = await requireRole(['credit_officer']);
    const result = await supabase.rpc('start_credit_review', {
      p_app: String(formData.get('application_id') ?? '')
    });
    if (result.error) {
      redirect(`/credit?error=${encodeURIComponent(result.error.message)}`);
    }
    redirect('/credit?notice=review-started');
  }

  async function decide(formData: FormData) {
    'use server';
    const { supabase } = await requireRole(['credit_officer']);
    const appId = String(formData.get('application_id') ?? '');
    const decision = String(formData.get('decision') ?? '');
    const comments = String(formData.get('comments') ?? '').trim();
    const reason = String(formData.get('reason') ?? '').trim();
    if (!['approved', 'rejected', 'info_required'].includes(decision)) {
      redirect('/credit?error=Choose+a+valid+credit+decision');
    }
    if (comments.length > 2000 || reason.length > 2000) {
      redirect('/credit?error=Review+comments+are+too+long');
    }
    const result = await supabase.rpc('credit_decide', {
      p_app: appId,
      p_decision: decision,
      p_comments: comments || null,
      p_reason: reason || null
    });
    if (result.error) redirect(`/credit?error=${encodeURIComponent(result.error.message)}`);
    redirect('/credit?notice=decision-recorded');
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Credit review queue</h1>
        <p className="text-sm text-slate-600">
          Review signed applications and record decisions with an auditable reason.
        </p>
      </div>
      {searchParams.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">{searchParams.error}</p>
      )}
      {searchParams.notice && (
        <p className="rounded-lg bg-green-50 p-3 text-sm text-ok">
          {searchParams.notice === 'review-started' ? 'Credit review started.' : 'Decision recorded.'}
        </p>
      )}
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          Credit applications could not be loaded.
        </p>
      ) : applications.length === 0 ? (
        <div className="panel text-sm text-slate-500">No applications are waiting for credit review.</div>
      ) : (
        applications.map((application) => (
          <article key={application.id} className="panel space-y-4">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm text-slate-500">{application.application_no}</p>
                <h2 className="text-lg font-semibold">
                  {application.customers?.company_name ?? 'Customer unavailable'}
                </h2>
                <p className="text-sm text-slate-600">
                  Registration {application.customers?.registration_number ?? '—'} ·{' '}
                  {application.quotations?.quotation_no ?? 'No quote'} ·{' '}
                  {application.quotations
                    ? formatContractTerm(application.quotations.contract_term_months)
                    : 'No quotation'}
                </p>
              </div>
              <StatusBadge status={application.status} />
            </header>
            <p className="text-sm text-slate-600">{application.customers?.physical_address}</p>
            <ul className="divide-y border-y text-sm">
              {(application.quotations?.quotation_items ?? []).map((item, index) => (
                <li key={`${application.id}-${index}`} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>{item.description} × {item.quantity}</span>
                  <span>
                    {item.monthly_amount === null ? '—' : `R ${Number(item.monthly_amount).toFixed(2)}`}/mo ·{' '}
                    {item.once_off_amount === null ? '—' : `R ${Number(item.once_off_amount).toFixed(2)}`} once-off
                  </span>
                </li>
              ))}
            </ul>
            {application.status === 'pending_credit' ? (
              <form action={startReview}>
                <input type="hidden" name="application_id" value={application.id} />
                <button className="btn-primary">Start review</button>
              </form>
            ) : (
              <form action={decide} className="grid gap-3 md:grid-cols-2">
                <input type="hidden" name="application_id" value={application.id} />
                <div>
                  <label className="label" htmlFor={`decision-${application.id}`}>Decision</label>
                  <select
                    className="field"
                    id={`decision-${application.id}`}
                    name="decision"
                    defaultValue=""
                    required
                  >
                    <option value="" disabled>Select decision</option>
                    <option value="approved">Approve</option>
                    <option value="info_required">Request information</option>
                    <option value="rejected">Reject</option>
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor={`reason-${application.id}`}>Reason (required unless approved)</label>
                  <input id={`reason-${application.id}`} name="reason" className="field" maxLength={2000} />
                </div>
                <div className="md:col-span-2">
                  <label className="label" htmlFor={`comments-${application.id}`}>Review notes</label>
                  <textarea id={`comments-${application.id}`} name="comments" className="field min-h-20" maxLength={2000} />
                </div>
                <div className="md:col-span-2">
                  <button className="btn-primary">Record credit decision</button>
                </div>
              </form>
            )}
          </article>
        ))
      )}
    </div>
  );
}
