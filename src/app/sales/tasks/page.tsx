import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import DataLoadError from '@/components/DataLoadError';

type Task = {
  id: string;
  title: string;
  description: string;
  due_at: string | null;
  status: string;
  customer_id: string | null;
  customers: { company_name: string } | null;
};

export default async function TasksPage({
  searchParams
}: {
  searchParams: { status?: string; error?: string; saved?: string };
}) {
  const { supabase } = await requireRole(['sales_rep']);
  const statusFilter = ['open', 'in_progress', 'completed'].includes(searchParams.status ?? '')
    ? searchParams.status
    : '';
  let taskQuery = supabase
    .from('tasks')
    .select('id, title, description, due_at, status, customer_id, customers(company_name)')
    .order('due_at', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false });
  if (statusFilter) taskQuery = taskQuery.eq('status', statusFilter);
  const [taskResult, customerResult, appResult] = await Promise.all([
    taskQuery,
    supabase.from('customers').select('id, company_name').order('company_name'),
    supabase
      .from('applications')
      .select('id, application_no, status, customers(company_name)')
      .in('status', ['draft', 'info_required'])
      .order('created_at', { ascending: false })
  ]);
  const rows = (taskResult.data ?? []) as unknown as Task[];
  const databaseError = taskResult.error || customerResult.error || appResult.error;

  async function addTask(formData: FormData) {
    'use server';
    const { supabase, profile } = await requireRole(['sales_rep']);
    const title = String(formData.get('title') ?? '').trim();
    const description = String(formData.get('description') ?? '').trim();
    const customerId = String(formData.get('customer_id') ?? '') || null;
    const dueInput = String(formData.get('due_at') ?? '');
    if (title.length < 2 || title.length > 200 || description.length > 2000) {
      redirect('/sales/tasks?error=Enter+a+valid+task+title+and+description');
    }
    let dueAt: string | null = null;
    if (dueInput) {
      const date = new Date(dueInput);
      if (Number.isNaN(date.getTime())) redirect('/sales/tasks?error=Choose+a+valid+due+date');
      dueAt = date.toISOString();
    }
    const { error } = await supabase.from('tasks').insert({
      assigned_to: profile.id,
      created_by: profile.id,
      customer_id: customerId,
      title,
      description,
      due_at: dueAt
    });
    if (error) redirect('/sales/tasks?error=The+task+could+not+be+saved');
    redirect('/sales/tasks?saved=1');
  }

  async function completeTask(formData: FormData) {
    'use server';
    const { supabase, profile } = await requireRole(['sales_rep']);
    const taskId = String(formData.get('task_id') ?? '');
    const { data, error } = await supabase
      .from('tasks')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', taskId)
      .eq('assigned_to', profile.id)
      .select('id')
      .maybeSingle();
    if (error || !data) redirect('/sales/tasks?error=Task+not+found+or+not+assigned+to+you');
    redirect('/sales/tasks?saved=1');
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">My tasks</h1>
        <p className="text-sm text-slate-600">Personal follow-ups and applications needing action.</p>
      </div>
      {searchParams.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          {searchParams.error}
        </p>
      )}
      {searchParams.saved && (
        <p role="status" className="ttg-success-state rounded-lg bg-green-50 p-3 text-sm text-ok">
          Task updated.
        </p>
      )}
      {databaseError ? (
        <DataLoadError title="Task data unavailable" error={databaseError} retryHref="/sales/tasks" />
      ) : (
        <>
          <form action={addTask} className="panel grid gap-3 md:grid-cols-2">
            <div>
              <label className="label" htmlFor="title">
                Task
              </label>
              <input id="title" name="title" className="field" required minLength={2} maxLength={200} />
            </div>
            <div>
              <label className="label" htmlFor="customer_id">
                Related customer
              </label>
              <select id="customer_id" name="customer_id" className="field" defaultValue="">
                <option value="">No customer</option>
                {(customerResult.data ?? []).map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.company_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="due_at">
                Due date and time
              </label>
              <input id="due_at" name="due_at" type="datetime-local" className="field" />
            </div>
            <div>
              <label className="label" htmlFor="description">
                Notes
              </label>
              <input id="description" name="description" className="field" maxLength={2000} />
            </div>
            <div className="md:col-span-2">
              <button className="btn-primary">Add task</button>
            </div>
          </form>
          <form className="flex flex-wrap items-center gap-2">
            <label htmlFor="status-filter" className="text-sm text-slate-600">
              Filter tasks
            </label>
            <select
              id="status-filter"
              name="status"
              defaultValue={statusFilter}
              className="field w-auto"
            >
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
            </select>
            <button className="btn-secondary">Apply</button>
          </form>
          <section className="space-y-3">
            <h2 className="font-semibold">Personal follow-ups</h2>
            {rows.length === 0 ? (
              <div className="panel text-sm text-slate-500">No tasks match this filter.</div>
            ) : (
              rows.map((task) => (
                <article key={task.id} className="panel flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold">{task.title}</p>
                    <p className="text-sm text-slate-600">
                      {task.customers?.company_name ?? 'No customer'} ·{' '}
                      {task.due_at ? new Date(task.due_at).toLocaleString() : 'No due date'}
                    </p>
                    {task.description && (
                      <p className="mt-1 text-sm text-slate-500">{task.description}</p>
                    )}
                  </div>
                  {task.status !== 'completed' ? (
                    <form action={completeTask}>
                      <input type="hidden" name="task_id" value={task.id} />
                      <button className="btn-secondary">Mark complete</button>
                    </form>
                  ) : (
                    <span className="badge bg-green-100 text-green-800">Completed</span>
                  )}
                </article>
              ))
            )}
          </section>
          <section className="space-y-3">
            <h2 className="font-semibold">Applications requiring follow-up</h2>
            {(appResult.data ?? []).length === 0 ? (
              <div className="panel text-sm text-slate-500">No applications need sales follow-up.</div>
            ) : (
              (appResult.data ?? []).map((application) => (
                <article
                  key={application.id}
                  className="panel flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-semibold">{application.application_no}</p>
                    <p className="text-sm text-slate-600">
                      {(Array.isArray(application.customers)
                        ? application.customers[0]
                        : application.customers
                      )?.company_name ?? 'Customer unavailable'} · {application.status.replaceAll('_', ' ')}
                    </p>
                  </div>
                  <Link href={`/sales/${application.id}/documents`} className="btn-secondary">
                    Continue application
                  </Link>
                </article>
              ))
            )}
          </section>
        </>
      )}
    </div>
  );
}
