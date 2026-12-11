import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import StatusBadge from '@/components/StatusBadge';

type CustomerProfile = {
  id: string;
  customer_no: string;
  company_name: string;
  registration_number: string;
  vat_number: string | null;
  industry: string;
  physical_address: string;
  created_at: string;
  customer_contacts: { full_name: string; email: string; telephone: string; is_primary: boolean }[];
  quotations: {
    id: string;
    quotation_no: string;
    status: string;
    created_at: string;
    quotation_items: {
      description: string;
      quantity: number;
      monthly_amount: number | null;
      once_off_amount: number | null;
    }[];
  }[];
  applications: { id: string; application_no: string; status: string; created_at: string }[];
};

const money = (value: number | null) =>
  value === null ? '—' : `R ${Number(value).toFixed(2)}`;

export default async function CustomerProfilePage({ params }: { params: { id: string } }) {
  const { supabase } = await requireRole(['sales_rep']);
  const { data, error } = await supabase
    .from('customers')
    .select(
      'id, customer_no, company_name, registration_number, vat_number, industry, physical_address, created_at, customer_contacts(full_name, email, telephone, is_primary), quotations(id, quotation_no, status, created_at, quotation_items(description, quantity, monthly_amount, once_off_amount)), applications(id, application_no, status, created_at)'
    )
    .eq('id', params.id)
    .maybeSingle();
  if (error) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Customer profile</h1>
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          The customer profile could not be loaded.
        </p>
        <Link href="/sales/customers" className="btn-secondary">
          Back to customers
        </Link>
      </div>
    );
  }
  if (!data) notFound();
  const customer = data as unknown as CustomerProfile;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">{customer.customer_no}</p>
          <h1 className="text-2xl font-semibold">{customer.company_name}</h1>
          <p className="text-sm text-slate-600">{customer.industry}</p>
        </div>
        <Link href={`/sales/quotes/new?customer=${customer.id}`} className="btn-primary">
          Create quotation
        </Link>
      </div>
      <section className="panel">
        <h2 className="mb-3 font-semibold">Company and contacts</h2>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Registration number</dt>
            <dd>{customer.registration_number}</dd>
          </div>
          <div>
            <dt className="text-slate-500">VAT number</dt>
            <dd>{customer.vat_number || 'Not provided'}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-slate-500">Physical address</dt>
            <dd>{customer.physical_address}</dd>
          </div>
        </dl>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {customer.customer_contacts.map((contact, index) => (
            <div key={`${contact.email}-${index}`} className="rounded-lg bg-slate-50 p-3 text-sm">
              <p className="font-medium">
                {contact.full_name}
                {contact.is_primary && <span className="ml-2 text-xs text-brand">Primary</span>}
              </p>
              <a className="text-brand" href={`mailto:${contact.email}`}>
                {contact.email}
              </a>
              <p>{contact.telephone}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="panel">
        <h2 className="mb-3 font-semibold">Quotation history</h2>
        {customer.quotations.length === 0 ? (
          <p className="text-sm text-slate-500">No quotations for this customer yet.</p>
        ) : (
          <ul className="divide-y">
            {customer.quotations.map((quote) => (
              <li key={quote.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">{quote.quotation_no}</p>
                  <p className="text-xs text-slate-500">
                    {quote.quotation_items.length} line item(s) ·{' '}
                    {new Date(quote.created_at).toLocaleDateString()}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    {quote.quotation_items
                      .map(
                        (item) =>
                          `${item.description} × ${item.quantity} · ${money(item.monthly_amount)}/mo · ${money(item.once_off_amount)} once-off`
                      )
                      .join('  |  ')}
                  </p>
                </div>
                <StatusBadge status={quote.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel">
        <h2 className="mb-3 font-semibold">Applications and installations</h2>
        {customer.applications.length === 0 ? (
          <p className="text-sm text-slate-500">No applications have been started.</p>
        ) : (
          <ul className="divide-y">
            {customer.applications.map((application) => (
              <li
                key={application.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <span>
                  {application.application_no} ·{' '}
                  {new Date(application.created_at).toLocaleDateString()}
                </span>
                <StatusBadge status={application.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
