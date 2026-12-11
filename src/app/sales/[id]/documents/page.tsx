import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import Stepper from '@/components/Stepper';
import { ALLOWED_MIME, DOC_TYPES, MAX_UPLOAD_BYTES } from '@/lib/validation';

export default async function DocumentsPage({
  params,
  searchParams
}: {
  params: { id: string };
  searchParams: { error?: string; ok?: string };
}) {
  const { supabase } = await requireRole(['sales_rep']);
  const [{ data: app }, { data: docs }] = await Promise.all([
    supabase
      .from('applications')
      .select('id, application_no, status')
      .eq('id', params.id)
      .maybeSingle(),
    supabase
      .from('customer_documents')
      .select('doc_type, file_name, size_bytes')
      .eq('application_id', params.id)
  ]);
  if (!app) notFound();
  const byType = new Map((docs ?? []).map((d) => [d.doc_type, d]));
  const missing = DOC_TYPES.filter((d) => !byType.has(d.key));

  async function upload(formData: FormData) {
    'use server';
    const { supabase, profile } = await requireRole(['sales_rep']);
    const type = String(formData.get('doc_type'));
    const file = formData.get('file') as File | null;
    const back = (q: string) => redirect(`/sales/${params.id}/documents?${q}`);
    if (!DOC_TYPES.some((d) => d.key === type)) back('error=Unknown+document+type');
    if (!file || file.size === 0) back('error=Choose+a+file+first');
    if (!ALLOWED_MIME[file!.type]) back('error=Only+PDF,+JPG+or+PNG+files+are+accepted');
    if (file!.size > MAX_UPLOAD_BYTES) back('error=File+is+larger+than+10+MB');
    const path = `${params.id}/documents/${type}.${ALLOWED_MIME[file!.type]}`;

    const old = await supabase
      .from('customer_documents')
      .select('storage_path')
      .eq('application_id', params.id)
      .eq('doc_type', type)
      .maybeSingle();
    if (old.data) {
      await supabase
        .from('customer_documents')
        .delete()
        .eq('application_id', params.id)
        .eq('doc_type', type);
      await supabase.storage.from('ttg-files').remove([old.data.storage_path]);
    }
    const up = await supabase.storage
      .from('ttg-files')
      .upload(path, file!, { contentType: file!.type, upsert: true });
    if (up.error) back('error=Upload+failed.+Please+try+again');
    const row = await supabase.from('customer_documents').insert({
      application_id: params.id,
      doc_type: type,
      storage_path: path,
      file_name: file!.name.slice(0, 200),
      mime_type: file!.type,
      size_bytes: file!.size,
      uploaded_by: profile.id
    });
    if (row.error) {
      await supabase.storage.from('ttg-files').remove([path]);
      back('error=The+file+was+uploaded+but+could+not+be+recorded.+Try+again');
    }
    back('ok=1');
  }

  async function remove(formData: FormData) {
    'use server';
    const { supabase } = await requireRole(['sales_rep']);
    const type = String(formData.get('doc_type'));
    const old = await supabase
      .from('customer_documents')
      .select('storage_path')
      .eq('application_id', params.id)
      .eq('doc_type', type)
      .maybeSingle();
    if (old.data) {
      await supabase
        .from('customer_documents')
        .delete()
        .eq('application_id', params.id)
        .eq('doc_type', type);
      await supabase.storage.from('ttg-files').remove([old.data.storage_path]);
    }
    redirect(`/sales/${params.id}/documents`);
  }

  async function view(formData: FormData) {
    'use server';
    const { supabase } = await requireRole(['sales_rep']);
    const d = await supabase
      .from('customer_documents')
      .select('storage_path')
      .eq('application_id', params.id)
      .eq('doc_type', String(formData.get('doc_type')))
      .maybeSingle();
    if (!d.data) redirect(`/sales/${params.id}/documents?error=Document+not+found`);
    const s = await supabase.storage.from('ttg-files').createSignedUrl(d.data!.storage_path, 60);
    if (s.error || !s.data) redirect(`/sales/${params.id}/documents?error=Could+not+open+document`);
    redirect(s.data!.signedUrl);
  }

  return (
    <div className="space-y-6">
      <Stepper current={3} />
      <div>
        <h1 className="text-2xl font-semibold">Supporting documents</h1>
        <p className="text-sm text-slate-600">
          {app.application_no}. PDF, JPG or PNG, up to 10 MB each. Files are stored privately.
        </p>
      </div>
      {searchParams.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          {searchParams.error}
        </p>
      )}
      {searchParams.ok && (
        <p className="rounded-lg bg-green-50 p-3 text-sm text-ok">Document uploaded.</p>
      )}
      <div
        className={`rounded-lg p-3 text-sm ${missing.length ? 'bg-amber-50 text-amber-800' : 'bg-green-50 text-ok'}`}
      >
        {missing.length
          ? `Missing: ${missing.map((m) => m.label).join(', ')}`
          : 'All four required documents are uploaded.'}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {DOC_TYPES.map((d) => {
          const have = byType.get(d.key);
          return (
            <div key={d.key} className="panel space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">{d.label}</h2>
                <span
                  className={`badge ${have ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}
                >
                  {have ? 'Uploaded' : 'Missing'}
                </span>
              </div>
              {have && (
                <p className="text-sm text-slate-600">
                  {have.file_name} ({Math.round(have.size_bytes / 1024)} KB)
                </p>
              )}
              <form action={upload} className="space-y-2">
                <input type="hidden" name="doc_type" value={d.key} />
                <input
                  type="file"
                  name="file"
                  accept="application/pdf,image/jpeg,image/png"
                  className="field py-2"
                  aria-label={`Choose file for ${d.label}`}
                />
                <button className="btn-primary">{have ? 'Replace' : 'Upload'}</button>
              </form>
              {have && (
                <div className="flex gap-2">
                  <form action={view}>
                    <input type="hidden" name="doc_type" value={d.key} />
                    <button className="btn-secondary">View</button>
                  </form>
                  <form action={remove}>
                    <input type="hidden" name="doc_type" value={d.key} />
                    <button className="btn-secondary">Delete</button>
                  </form>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap justify-between gap-3">
        <Link href={`/sales/${params.id}/products`} className="btn-secondary">
          Back
        </Link>
        <div className="flex gap-3">
          <Link href="/sales" className="btn-secondary">
            Cancel
          </Link>
          {missing.length === 0 ? (
            <Link href={`/sales/${params.id}/agreement`} className="btn-primary">
              Next: Agreement and signatures
            </Link>
          ) : (
            <span className="btn-secondary cursor-not-allowed opacity-60">
              Upload all required documents to continue
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
