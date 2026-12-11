import Link from 'next/link';
import { requireRole } from '@/lib/auth';

type Row = {
  id: string;
  customer_no: string;
  company_name: string;
  industry: string;
  customer_contacts: { full_name: string; email: string; telephone: string }[];
};

export default async function CustomersPage({ searchParams }: { searchParams: { q?: string } }) {
  const { supabase } = await requireRole(['sales_rep']);
  const q = (searchParams.q ?? '').trim().replace(/[%,()]/g, '');
  let query = supabase
    .from('customers')
    .select(
      'id, customer_no, company_name, industry, customer_contacts(full_name, email, telephone)'
    )
    .order('created_at', { ascending: false });
  if (q) query = query.ilike('company_name', `%${q}%`);
  const { data, error } = await query;
  const rows = (data ?? []) as unknown as Row[];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Customers</h1>
        <Link href="/sales/new" className="btn-primary">
          New customer
        </Link>
      </div>
      <form className="flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search by company name"
          className="field max-w-sm"
          aria-label="Search customers"
        />
        <button className="btn-secondary">Search</button>
      </form>
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          Customers could not be loaded.
        </p>
      ) : <div className="panel overflow-x-auto">
        {rows.length === 0 ? (
          <p className="text-sm text-slate-500">No customers found.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-slate-500">
              <tr>
                <th className="py-2">Customer no.</th>
                <th>Company</th>
                <th>Industry</th>
                <th>Contact</th>
                <th>Telephone</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((c) => (
                <tr key={c.id}>
                  <td className="py-2">{c.customer_no}</td>
                  <td className="font-medium">
                    <Link href={`/sales/customers/${c.id}`} className="text-brand hover:underline">
                      {c.company_name}
                    </Link>
                  </td>
                  <td>{c.industry}</td>
                  <td>{c.customer_contacts[0]?.full_name}</td>
                  <td>{c.customer_contacts[0]?.telephone}</td>
                  <td>
                    <Link href={`/sales/customers/${c.id}`} className="text-brand">
                      Profile
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>}
    </div>
  );
}
