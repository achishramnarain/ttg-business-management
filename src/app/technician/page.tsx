import { Buffer } from 'node:buffer';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import StatusBadge from '@/components/StatusBadge';

type ChecklistItem = { id: string; label: string; requires_value: boolean; done: boolean; value: string | null };
type Job = {
  id: string;
  application_id: string;
  status: string;
  scheduled_for: string | null;
  notes: string | null;
  applications: {
    application_no: string;
    customers: { company_name: string } | null;
  } | null;
  installation_checklist_items: ChecklistItem[];
};

export default async function TechnicianPage({
  searchParams
}: {
  searchParams: { error?: string; notice?: string };
}) {
  const { supabase } = await requireRole(['technician']);
  const { data, error } = await supabase
    .from('installation_jobs')
    .select(
      'id, application_id, status, scheduled_for, notes, applications(application_no, customers(company_name)), installation_checklist_items(id, label, requires_value, done, value)'
    )
    .order('scheduled_for', { ascending: true, nullsFirst: false });
  const jobs = (data ?? []) as unknown as Job[];

  async function startJob(formData: FormData) {
    'use server';
    const { supabase } = await requireRole(['technician']);
    const result = await supabase.rpc('start_installation', {
      p_app: String(formData.get('application_id') ?? '')
    });
    if (result.error) redirect(`/technician?error=${encodeURIComponent(result.error.message)}`);
    redirect('/technician?notice=started');
  }

  async function saveChecklist(formData: FormData) {
    'use server';
    const { supabase } = await requireRole(['technician']);
    const itemId = String(formData.get('item_id') ?? '');
    const jobId = String(formData.get('job_id') ?? '');
    const checked = String(formData.get('done') ?? '') === 'on';
    const value = String(formData.get('value') ?? '').trim();
    if (value.length > 500) redirect('/technician?error=Checklist+value+is+too+long');
    const result = await supabase
      .from('installation_checklist_items')
      .update({ done: checked, value: value || null })
      .eq('id', itemId)
      .eq('job_id', jobId);
    if (result.error) redirect(`/technician?error=${encodeURIComponent(result.error.message)}`);
    redirect('/technician?notice=checklist-saved');
  }

  async function completeJob(formData: FormData) {
    'use server';
    const { supabase } = await requireRole(['technician']);
    const appId = String(formData.get('application_id') ?? '');
    const jobId = String(formData.get('job_id') ?? '');
    const signerName = String(formData.get('signoff_name') ?? '').trim();
    const notes = String(formData.get('notes') ?? '').trim();
    const file = formData.get('signoff') as File | null;
    if (signerName.length < 2 || signerName.length > 150) {
      redirect('/technician?error=Enter+the+customer+sign-off+name');
    }
    if (notes.length > 2000) redirect('/technician?error=Installation+notes+are+too+long');
    if (!file || file.size === 0 || file.size > 5 * 1024 * 1024) {
      redirect('/technician?error=Choose+a+sign-off+image+up+to+5+MB');
    }
    const extension = file!.type === 'image/png' ? 'png' : file!.type === 'image/jpeg' ? 'jpg' : '';
    if (!extension) redirect('/technician?error=Sign-off+image+must+be+PNG+or+JPEG');
    const path = `${appId}/signatures/installation-${jobId}.${extension}`;
    const upload = await supabase.storage
      .from('ttg-files')
      .upload(path, Buffer.from(await file!.arrayBuffer()), {
        contentType: file!.type,
        upsert: true
      });
    if (upload.error) redirect('/technician?error=Sign-off+image+could+not+be+stored');
    const result = await supabase.rpc('complete_installation', {
      p_app: appId,
      p_signoff_name: signerName,
      p_signoff_path: path,
      p_notes: notes || null
    });
    if (result.error) {
      await supabase.storage.from('ttg-files').remove([path]);
      redirect(`/technician?error=${encodeURIComponent(result.error.message)}`);
    }
    redirect('/technician?notice=completed');
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">My installations</h1>
        <p className="text-sm text-slate-600">Assigned site work, checklist, and customer sign-off.</p>
      </div>
      {searchParams.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">{searchParams.error}</p>
      )}
      {searchParams.notice && (
        <p className="rounded-lg bg-green-50 p-3 text-sm text-ok">
          {searchParams.notice === 'completed'
            ? 'Installation completed and sent to accounts for billing.'
            : searchParams.notice === 'started'
              ? 'Installation started.'
              : 'Checklist saved.'}
        </p>
      )}
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          Assigned installations could not be loaded.
        </p>
      ) : jobs.length === 0 ? (
        <div className="panel text-sm text-slate-500">No installations are assigned to you.</div>
      ) : (
        jobs.map((job) => (
          <article key={job.id} className="panel space-y-4">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm text-slate-500">{job.applications?.application_no}</p>
                <h2 className="text-lg font-semibold">{job.applications?.customers?.company_name}</h2>
                <p className="text-sm text-slate-600">
                  {job.scheduled_for ? new Date(job.scheduled_for).toLocaleString() : 'Time not scheduled'}
                </p>
              </div>
              <StatusBadge status={job.status} />
            </header>
            {job.status === 'scheduled' && (
              <form action={startJob}>
                <input type="hidden" name="application_id" value={job.application_id} />
                <button className="btn-primary">Start installation</button>
              </form>
            )}
            {job.status === 'in_progress' && (
              <>
                <section className="space-y-2">
                  <h3 className="font-semibold">Installation checklist</h3>
                  {job.installation_checklist_items.length === 0 ? (
                    <p className="text-sm text-slate-500">No checklist items were generated.</p>
                  ) : (
                    job.installation_checklist_items.map((item) => (
                      <form
                        key={item.id}
                        action={saveChecklist}
                        className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,0.8fr)_auto] sm:items-end"
                      >
                        <input type="hidden" name="item_id" value={item.id} />
                        <input type="hidden" name="job_id" value={job.id} />
                        <label className="flex items-center gap-2 text-sm">
                          <input type="checkbox" name="done" defaultChecked={item.done} />
                          {item.label}{item.requires_value ? ' *' : ''}
                        </label>
                        <div>
                          <label className="label" htmlFor={`value-${item.id}`}>
                            Recorded value {item.requires_value ? '(required)' : '(optional)'}
                          </label>
                          <input
                            id={`value-${item.id}`}
                            name="value"
                            className="field"
                            defaultValue={item.value ?? ''}
                            required={item.requires_value}
                            maxLength={500}
                          />
                        </div>
                        <button className="btn-secondary">Save item</button>
                      </form>
                    ))
                  )}
                </section>
                <form action={completeJob} className="grid gap-3 rounded-lg bg-slate-50 p-4 md:grid-cols-2">
                  <input type="hidden" name="application_id" value={job.application_id} />
                  <input type="hidden" name="job_id" value={job.id} />
                  <div>
                    <label className="label" htmlFor={`signoff-name-${job.id}`}>Customer sign-off name</label>
                    <input
                      id={`signoff-name-${job.id}`}
                      name="signoff_name"
                      className="field"
                      required
                      minLength={2}
                      maxLength={150}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor={`signoff-${job.id}`}>Customer signature image</label>
                    <input
                      id={`signoff-${job.id}`}
                      name="signoff"
                      type="file"
                      accept="image/png,image/jpeg"
                      className="field py-2"
                      required
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="label" htmlFor={`notes-${job.id}`}>Installation notes</label>
                    <textarea id={`notes-${job.id}`} name="notes" className="field min-h-20" maxLength={2000} />
                  </div>
                  <div className="md:col-span-2">
                    <button className="btn-primary">Complete installation and send to accounts</button>
                  </div>
                </form>
              </>
            )}
            {job.status === 'completed' && (
              <p className="text-sm text-green-800">Installation signed off and ready for billing.</p>
            )}
          </article>
        ))
      )}
    </div>
  );
}
