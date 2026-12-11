import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { formatContractTerm } from '@/lib/quotations';

const SIGNATURE_TYPES = ['customer', 'authorised_signatory'] as const;
const MAX_SIGNATURE_BYTES = 5 * 1024 * 1024;
const money = (value: number | null) =>
  value === null ? '—' : `R ${Number(value).toFixed(2)}`;

export default async function AgreementPage({
  params,
  searchParams
}: {
  params: { id: string };
  searchParams: { error?: string; notice?: string };
}) {
  const { supabase } = await requireRole(['sales_rep']);
  const [{ data: application, error }, { data: documents }] = await Promise.all([
    supabase
      .from('applications')
      .select(
        'id, application_no, status, quotation_id, customers(company_name, registration_number, physical_address), agreements(id, version, status, document_hash, pdf_path, created_at)'
      )
      .eq('id', params.id)
      .maybeSingle(),
    supabase.from('customer_documents').select('doc_type').eq('application_id', params.id)
  ]);
  if (error) {
    return (
      <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
        The agreement could not be loaded.
      </p>
    );
  }
  if (!application) notFound();

  const { data: quoteItems, error: itemError } = application.quotation_id
    ? await supabase
        .from('quotation_items')
        .select('description, quantity, monthly_amount, once_off_amount')
        .eq('quotation_id', application.quotation_id)
        .order('sort_order')
    : { data: [], error: null };
  const agreements = (application.agreements ?? []) as {
    id: string;
    version: number;
    status: string;
    document_hash: string;
    pdf_path: string | null;
    created_at: string;
  }[];
  const latest = agreements.sort((a, b) => b.version - a.version)[0];
  const { data: signatures, error: signatureError } = latest
    ? await supabase
        .from('signatures')
        .select('signer_capacity, signer_name, signed_at')
        .eq('agreement_id', latest.id)
        .eq('agreement_hash', latest.document_hash)
    : { data: [], error: null };
  const signedTypes = new Set((signatures ?? []).map((signature) => signature.signer_capacity));
  const customerRows = application.customers as unknown as {
    company_name: string;
    registration_number: string;
    physical_address: string;
  }[];
  const customer = customerRows[0] ?? null;

  async function generateAgreement() {
    'use server';
    const { supabase, profile } = await requireRole(['sales_rep']);
    const errorPage = (message: string): never =>
      redirect(`/sales/${params.id}/agreement?error=${encodeURIComponent(message)}`);
    const { data: app, error: appError } = await supabase
      .from('applications')
      .select('id, application_no, quotation_id, contract_term_months, customers(company_name, registration_number, physical_address)')
      .eq('id', params.id)
      .maybeSingle();
    if (appError || !app) return errorPage('Application not found.');
    const docs = await supabase
      .from('customer_documents')
      .select('id', { count: 'exact', head: true })
      .eq('application_id', params.id);
    if (docs.error || (docs.count ?? 0) < 4) {
      return errorPage('Upload all four required documents before generating the agreement.');
    }
    if (!app.quotation_id) return errorPage('A workbook-backed quotation is required for this agreement.');
    const lines = await supabase
      .from('quotation_items')
      .select('description, quantity, monthly_amount, once_off_amount')
      .eq('quotation_id', app.quotation_id)
      .order('sort_order');
    if (lines.error || !lines.data?.length) return errorPage('The linked quotation has no line items.');
    const quoteLines = lines.data;

    const customerRows = app.customers as unknown as {
      company_name: string;
      registration_number: string;
      physical_address: string;
    }[];
    const customerInfo = customerRows[0];
    if (!customerInfo) return errorPage('Customer information is unavailable.');
    const previous = await supabase
      .from('agreements')
      .select('version')
      .eq('application_id', params.id)
      .order('version', { ascending: false })
      .limit(1);
    if (previous.error) return errorPage('Agreement version could not be loaded.');
    const version = (previous.data?.[0]?.version ?? 0) + 1;
    const agreementBody = {
      application_no: app.application_no,
      contract_term_months: app.contract_term_months,
      customer: customerInfo,
      items: quoteLines,
      generated_at: new Date().toISOString(),
      notice:
        'Internal TTG agreement preview. Contract terms and e-signature integration require legal and provider approval.'
    };
    const document = await PDFDocument.create();
    let page = document.addPage([595, 842]);
    const font = await document.embedFont(StandardFonts.Helvetica);
    const bold = await document.embedFont(StandardFonts.HelveticaBold);
    let y = 790;
    const write = (text: string, size = 10, isBold = false) => {
      if (y < 70) {
        page = document.addPage([595, 842]);
        y = 790;
      }
      page.drawText(text.slice(0, 110), {
        x: 48,
        y,
        size,
        font: isBold ? bold : font,
        color: rgb(0.08, 0.16, 0.28)
      });
      y -= size + 8;
    };
    write('TTG BUSINESS SERVICE AGREEMENT', 18, true);
    write(`Application ${app.application_no} · Version ${version}`, 11, true);
    write(`Customer: ${customerInfo.company_name}`);
    write(`Registration number: ${customerInfo.registration_number}`);
    write(`Address: ${customerInfo.physical_address}`);
    y -= 6;
    write('Quoted products and services', 12, true);
    for (const item of quoteLines) {
      write(
        `${item.description} x ${item.quantity} | ${money(item.monthly_amount)}/month | ${money(item.once_off_amount)} once-off`
      );
    }
    y -= 8;
    write('Pricing and term', 12, true);
    write(`Contract term: ${formatContractTerm(app.contract_term_months)}.`);
    write('Any price shown is in South African Rand (ZAR). Applicable taxes and final terms must be confirmed.');
    y -= 8;
    write('Signature', 12, true);
    write('Customer and authorised signatory signatures are required before credit submission.');
    write('This generated document is a workflow preview and is not legal advice or a certified e-signature.');
    write('TTG must approve final contractual terms before using this document with customers.', 9);
    const bytes = await document.save();
    const hash = createHash('sha256').update(bytes).digest('hex');
    const path = `${params.id}/agreements/v${version}.pdf`;
    const upload = await supabase.storage
      .from('ttg-files')
      .upload(path, Buffer.from(bytes), { contentType: 'application/pdf', upsert: false });
    if (upload.error) return errorPage('The agreement PDF could not be stored.');
    const record = await supabase.from('agreements').insert({
      application_id: params.id,
      version,
      template_version: 'TTG-Workflow-Preview-1',
      body: agreementBody,
      document_hash: hash,
      pdf_path: path,
      created_by: profile.id
    });
    if (record.error) {
      await supabase.storage.from('ttg-files').remove([path]);
      return errorPage('The agreement record could not be saved.');
    }
    const transition = await supabase.rpc('mark_awaiting_signature', { p_app: params.id });
    if (transition.error) {
      return errorPage(`Agreement saved, but signature workflow could not start: ${transition.error.message}`);
    }
    redirect(`/sales/${params.id}/agreement?notice=generated`);
  }

  async function beginSignature() {
    'use server';
    const { supabase } = await requireRole(['sales_rep']);
    const { error: transitionError } = await supabase.rpc('mark_awaiting_signature', {
      p_app: params.id
    });
    if (transitionError) {
      redirect(`/sales/${params.id}/agreement?error=${encodeURIComponent(transitionError.message)}`);
    }
    redirect(`/sales/${params.id}/agreement?notice=generated`);
  }

  async function uploadSignature(formData: FormData) {
    'use server';
    const { supabase } = await requireRole(['sales_rep']);
    const errorPage = (message: string): never =>
      redirect(`/sales/${params.id}/agreement?error=${encodeURIComponent(message)}`);
    const agreementId = String(formData.get('agreement_id') ?? '');
    const capacity = String(formData.get('signer_capacity') ?? '');
    const signerName = String(formData.get('signer_name') ?? '').trim();
    const file = formData.get('signature') as File | null;
    if (!SIGNATURE_TYPES.includes(capacity as (typeof SIGNATURE_TYPES)[number])) {
      return errorPage('Choose a valid signer role.');
    }
    if (signerName.length < 2 || signerName.length > 150) return errorPage('Enter the signatory’s full name.');
    if (!file || file.size === 0 || file.size > MAX_SIGNATURE_BYTES) {
      return errorPage('Choose a signature image up to 5 MB.');
    }
    const extension = file!.type === 'image/png' ? 'png' : file!.type === 'image/jpeg' ? 'jpg' : '';
    if (!extension) return errorPage('Signature must be a PNG or JPEG image.');
    const agreement = await supabase
      .from('agreements')
      .select('id, document_hash, status')
      .eq('id', agreementId)
      .eq('application_id', params.id)
      .maybeSingle();
    if (agreement.error || !agreement.data || agreement.data.status !== 'sent_for_signature') {
      return errorPage('The agreement is not awaiting signatures.');
    }
    const alreadySigned = await supabase
      .from('signatures')
      .select('id')
      .eq('agreement_id', agreementId)
      .eq('signer_capacity', capacity)
      .eq('agreement_hash', agreement.data.document_hash)
      .maybeSingle();
    if (alreadySigned.error || alreadySigned.data) {
      return errorPage('This signer has already signed, or their signature record could not be checked.');
    }
    const path = `${params.id}/signatures/${agreementId}-${capacity}.${extension}`;
    const uploaded = await supabase.storage
      .from('ttg-files')
      .upload(path, file!, { contentType: file!.type, upsert: true });
    if (uploaded.error) return errorPage('The signature image could not be stored.');
    const inserted = await supabase.from('signatures').insert({
      agreement_id: agreementId,
      signer_capacity: capacity,
      signer_name: signerName,
      signature_image_path: path,
      agreement_hash: agreement.data.document_hash,
      signature_type: 'uploaded_image'
    });
    if (inserted.error) {
      await supabase.storage.from('ttg-files').remove([path]);
      return errorPage('The signature could not be recorded. Check that this signer has not already signed.');
    }
    redirect(`/sales/${params.id}/agreement?notice=signed`);
  }

  async function viewAgreement() {
    'use server';
    const { supabase } = await requireRole(['sales_rep']);
    const { data, error: queryError } = await supabase
      .from('agreements')
      .select('pdf_path')
      .eq('application_id', params.id)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (queryError || !data?.pdf_path) {
      redirect(`/sales/${params.id}/agreement?error=Agreement+PDF+not+found`);
    }
    const signedUrl = await supabase.storage.from('ttg-files').createSignedUrl(data.pdf_path, 60);
    if (signedUrl.error || !signedUrl.data) {
      redirect(`/sales/${params.id}/agreement?error=Could+not+open+the+agreement`);
    }
    redirect(signedUrl.data.signedUrl);
  }

  async function submitToCredit() {
    'use server';
    const { supabase } = await requireRole(['sales_rep']);
    const { error: rpcError } = await supabase.rpc('submit_to_credit', { p_app: params.id });
    if (rpcError) {
      redirect(`/sales/${params.id}/agreement?error=${encodeURIComponent(rpcError.message)}`);
    }
    redirect('/sales/applications');
  }

  const docsReady = (documents?.length ?? 0) >= 4;
  const signedCount = SIGNATURE_TYPES.filter((type) => signedTypes.has(type)).length;
  const existingItems = quoteItems ?? [];

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm text-slate-500">{application.application_no}</p>
        <h1 className="text-2xl font-semibold">Agreement and signatures</h1>
        <p className="text-sm text-slate-600">
          Review the quote snapshot, generate a versioned PDF, and capture both signatories.
        </p>
      </div>
      {(itemError || signatureError) && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          Agreement information could not be fully loaded.
        </p>
      )}
      {searchParams.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          {searchParams.error}
        </p>
      )}
      {searchParams.notice && (
        <p className="rounded-lg bg-green-50 p-3 text-sm text-ok">
          {searchParams.notice === 'generated' ? 'Agreement generated and sent for signatures.' : 'Signature recorded.'}
        </p>
      )}
      <div className="panel space-y-3">
        <div>
          <h2 className="font-semibold">{customer?.company_name ?? 'Customer'}</h2>
          <p className="text-sm text-slate-600">
            {customer?.registration_number} · {customer?.physical_address}
          </p>
        </div>
        <ul className="divide-y border-t text-sm">
          {existingItems.map((item, index) => (
            <li key={`${item.description}-${index}`} className="flex flex-wrap justify-between gap-2 py-2">
              <span>{item.description} × {item.quantity}</span>
              <span>{money(item.monthly_amount)}/month · {money(item.once_off_amount)} once-off</span>
            </li>
          ))}
        </ul>
      </div>
      {!docsReady && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Upload all four required supporting documents before generating the agreement.
        </p>
      )}
      <div className="panel flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">
            {latest ? `Agreement v${latest.version}` : 'No agreement generated'}
          </p>
          <p className="text-sm text-slate-600">
            {latest ? `Status: ${latest.status.replaceAll('_', ' ')}` : 'Generate a preview from the linked quotation.'}
          </p>
        </div>
        {latest ? (
          <div className="flex flex-wrap gap-2">
            <form action={viewAgreement}>
              <button className="btn-secondary">View PDF</button>
            </form>
            {latest.status === 'generated' && docsReady && (
              <form action={beginSignature}>
                <button className="btn-primary">Send for signatures</button>
              </form>
            )}
          </div>
        ) : (
          <form action={generateAgreement}>
            <button className="btn-primary" disabled={!docsReady || existingItems.length === 0}>
              Generate agreement PDF
            </button>
          </form>
        )}
      </div>
      {latest && latest.status === 'sent_for_signature' && (
        <section className="grid gap-4 md:grid-cols-2">
          {SIGNATURE_TYPES.map((capacity) => (
            <div key={capacity} className="panel space-y-3">
              <h2 className="font-semibold">
                {capacity === 'customer' ? 'Customer signature' : 'Authorised signatory'}
              </h2>
              {signedTypes.has(capacity) ? (
                <p className="text-sm text-green-800">
                  Signed by {(signatures ?? []).find((signer) => signer.signer_capacity === capacity)?.signer_name}
                </p>
              ) : (
                <form action={uploadSignature} className="space-y-3">
                  <input type="hidden" name="agreement_id" value={latest.id} />
                  <input type="hidden" name="signer_capacity" value={capacity} />
                  <div>
                    <label className="label" htmlFor={`signer-${capacity}`}>Full name</label>
                    <input
                      id={`signer-${capacity}`}
                      name="signer_name"
                      className="field"
                      required
                      minLength={2}
                      maxLength={150}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor={`signature-${capacity}`}>Signature image</label>
                    <input
                      id={`signature-${capacity}`}
                      name="signature"
                      type="file"
                      accept="image/png,image/jpeg"
                      className="field py-2"
                      required
                    />
                  </div>
                  <p className="text-xs text-slate-500">
                    Private PNG/JPEG evidence, max 5 MB. This is not a certified e-signature.
                  </p>
                  <button className="btn-primary">Record signature</button>
                </form>
              )}
            </div>
          ))}
        </section>
      )}
      {latest?.status === 'signed' && signedCount === 2 && (
        <div className="panel flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-green-800">Both signatories have signed this agreement version.</p>
          <form action={submitToCredit}>
            <button className="btn-primary">Submit to credit review</button>
          </form>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <Link href={`/sales/${params.id}/documents`} className="btn-secondary">Supporting documents</Link>
        <Link href="/sales/applications" className="btn-secondary">Application tracking</Link>
      </div>
    </div>
  );
}
