import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import StatusBadge from '@/components/StatusBadge';
import { fromLocalInput, toLocalInput } from '@/lib/dates';

type InstallationApplication = {
  id: string;
  application_no: string;
  status: string;
  customers: { company_name: string } | null;
  installation_jobs: {
    status: string;
    scheduled_for: string | null;
    technician_id: string | null;
    notes: string | null;
  }[];
};

export default async function OperationsPage({
  searchParams
}: {
  searchParams: { error?: string; notice?: string };
}) {
  const { supabase } = await requireRole(['operations_manager']);
  const [applicationsResult, techniciansResult] = await Promise.all([
    supabase
      .from('applications')
      .select(
        'id, application_no, status, customers(company_name), installation_jobs(status, scheduled_for, technician_id, notes)'
      )
      .in('status', ['approved', 'scheduled', 'in_progress'])
      .order('created_at', { ascending: true }),
    supabase.from('profiles').select('id, full_name').eq('role', 'technician').eq('active', true)
  ]);
  const applications = (applicationsResult.data ?? []) as unknown as InstallationApplication[];

  async function schedule(formData: FormData) {
    'use server';
    const { supabase } = await requireRole(['operations_manager']);
    const appId = String(formData.get('application_id') ?? '');
    const technicianId = String(formData.get('technician_id') ?? '');
    const whenInput = String(formData.get('scheduled_for') ?? '');
    if (
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(whenInput) ||
      Number.isNaN(new Date(`${whenInput}:00+02:00`).getTime()) ||
      !technicianId
    ) {
      redirect('/operations?error=Choose+an+active+technician+and+valid+installation+time');
    }
    const result = await supabase.rpc('schedule_installation', {
      p_app: appId,
      p_when: fromLocalInput(whenInput),
      p_tech: technicianId
    });
    if (result.error) redirect(`/operations?error=${encodeURIComponent(result.error.message)}`);
    redirect('/operations?notice=scheduled');
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Installation scheduling</h1>
        <p className="text-sm text-slate-600">
          Assign approved work to an active technician and track installation progress.
        </p>
      </div>
      {searchParams.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">{searchParams.error}</p>
      )}
      {searchParams.notice && (
        <p className="rounded-lg bg-green-50 p-3 text-sm text-ok">Installation scheduled.</p>
      )}
      {(applicationsResult.error || techniciansResult.error) ? (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          Installation data could not be loaded.
        </p>
      ) : applications.length === 0 ? (
        <div className="panel text-sm text-slate-500">No approved installations need scheduling.</div>
      ) : (
        applications.map((application) => {
          const job = application.installation_jobs[0];
          return (
            <article key={application.id} className="panel space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-slate-500">{application.application_no}</p>
                  <h2 className="font-semibold">{application.customers?.company_name}</h2>
                </div>
                <StatusBadge status={application.status} />
              </div>
              {job?.scheduled_for && (
                <p className="text-sm text-slate-600">
                  Scheduled {new Date(job.scheduled_for).toLocaleString()}
                  {job.notes ? ` · ${job.notes}` : ''}
                </p>
              )}
              {application.status === 'approved' || application.status === 'scheduled' ? (
                <form action={schedule} className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
                  <input type="hidden" name="application_id" value={application.id} />
                  <div>
                    <label className="label" htmlFor={`time-${application.id}`}>Installation date and time</label>
                    <input
                      id={`time-${application.id}`}
                      name="scheduled_for"
                      type="datetime-local"
                      className="field"
                      required
                      defaultValue={
                        job?.scheduled_for
                          ? toLocalInput(job.scheduled_for)
                          : undefined
                      }
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor={`tech-${application.id}`}>Technician</label>
                    <select
                      id={`tech-${application.id}`}
                      name="technician_id"
                      className="field"
                      required
                      defaultValue={job?.technician_id ?? ''}
                    >
                      <option value="" disabled>Select technician</option>
                      {(techniciansResult.data ?? []).map((technician) => (
                        <option key={technician.id} value={technician.id}>{technician.full_name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="self-end">
                    <button className="btn-primary">{job ? 'Update schedule' : 'Schedule'}</button>
                  </div>
                </form>
              ) : (
                <p className="text-sm text-slate-600">Technician is completing this installation.</p>
              )}
            </article>
          );
        })
      )}
    </div>
  );
}
