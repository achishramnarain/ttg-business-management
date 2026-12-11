import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { formatDateTime, fromLocalInput } from '@/lib/dates';

export default async function AppointmentsPage({
  searchParams
}: {
  searchParams: { error?: string };
}) {
  const { supabase } = await requireRole(['sales_rep']);
  const [appts, customers] = await Promise.all([
    supabase
      .from('appointments')
      .select('id, title, starts_at, customers(company_name)')
      .gte('starts_at', new Date(Date.now() - 24 * 3600 * 1000).toISOString())
      .order('starts_at'),
    supabase.from('customers').select('id, company_name').order('company_name')
  ]);

  async function add(formData: FormData) {
    'use server';
    const { supabase, profile } = await requireRole(['sales_rep']);
    const title = String(formData.get('title') ?? '').trim();
    const when = String(formData.get('starts_at') ?? '');
    const customer = String(formData.get('customer_id') ?? '');
    if (title.length < 2 || title.length > 200 || !when)
      redirect('/sales/appointments?error=Enter+a+valid+title+and+a+date+and+time');
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when) || Number.isNaN(new Date(when).getTime())) {
      redirect('/sales/appointments?error=Choose+a+valid+appointment+date+and+time');
    }
    const startsAt = fromLocalInput(when);
    if (new Date(startsAt).getTime() < Date.now()) {
      redirect('/sales/appointments?error=Appointment+time+cannot+be+in+the+past');
    }
    if (customer) {
      const { data: customerRow, error: customerError } = await supabase
        .from('customers')
        .select('id')
        .eq('id', customer)
        .maybeSingle();
      if (customerError || !customerRow) {
        redirect('/sales/appointments?error=Choose+an+accessible+customer');
      }
    }
    const { error } = await supabase.from('appointments').insert({
      sales_rep_id: profile.id,
      title,
      starts_at: startsAt,
      customer_id: customer || null
    });
    if (error) redirect('/sales/appointments?error=The+appointment+could+not+be+saved');
    redirect('/sales/appointments');
  }

  async function remove(formData: FormData) {
    'use server';
    const { supabase } = await requireRole(['sales_rep']);
    const { data, error } = await supabase
      .from('appointments')
      .delete()
      .eq('id', String(formData.get('id')))
      .select('id')
      .maybeSingle();
    if (error || !data) redirect('/sales/appointments?error=The+appointment+could+not+be+deleted');
    redirect('/sales/appointments');
  }

  const list = (appts.data ?? []) as unknown as {
    id: string;
    title: string;
    starts_at: string;
    customers: { company_name: string } | null;
  }[];

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Appointments</h1>
      {searchParams.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          {searchParams.error}
        </p>
      )}
      {(appts.error || customers.error) && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          Appointment data could not be fully loaded.
        </p>
      )}
      <form action={add} className="panel grid gap-4 md:grid-cols-4">
        <div className="md:col-span-2">
          <label className="label" htmlFor="title">
            Title
          </label>
          <input
            id="title"
            name="title"
            className="field"
            required
            minLength={2}
            maxLength={200}
            placeholder="Site visit – ABC Technologies"
          />
        </div>
        <div>
          <label className="label" htmlFor="starts_at">
            Date and time (SA time)
          </label>
          <input id="starts_at" name="starts_at" type="datetime-local" className="field" />
        </div>
        <div>
          <label className="label" htmlFor="customer_id">
            Customer (optional)
          </label>
          <select id="customer_id" name="customer_id" className="field">
            <option value="">None</option>
            {(customers.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.company_name}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-4">
          <button className="btn-primary">Add appointment</button>
        </div>
      </form>
      <div className="panel">
        {list.length === 0 ? (
          <p className="text-sm text-slate-500">No upcoming appointments.</p>
        ) : (
          <ul className="divide-y text-sm">
            {list.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-3">
                <span>
                  <span className="mr-3 text-slate-500">{formatDateTime(a.starts_at)}</span>
                  {a.title}
                  {a.customers && (
                    <span className="text-slate-500"> · {a.customers.company_name}</span>
                  )}
                </span>
                <form action={remove}>
                  <input type="hidden" name="id" value={a.id} />
                  <button className="btn-secondary">Delete</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
