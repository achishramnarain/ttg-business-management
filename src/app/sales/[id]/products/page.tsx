import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';

export default async function ProductsPage({ params }: { params: { id: string } }) {
  const { supabase } = await requireRole(['sales_rep']);
  const { data: application, error } = await supabase
    .from('applications')
    .select('id, customer_id, quotation_id, application_no, customers(company_name)')
    .eq('id', params.id)
    .maybeSingle();
  if (error) {
    return (
      <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
        The application could not be loaded.
      </p>
    );
  }
  if (!application) notFound();
  if (application.quotation_id) redirect(`/sales/${params.id}/documents`);

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-slate-500">{application.application_no}</p>
        <h1 className="text-2xl font-semibold">Quotation required</h1>
      </div>
      <div className="panel space-y-3">
        <p className="text-sm text-slate-600">
          This legacy application has no linked quotation. The old placeholder price list has been
          retired; new products and customer prices must be captured from the workbook-backed
          quotation workflow.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href={`/sales/quotes/new?customer=${application.customer_id}`} className="btn-primary">
            Create workbook-backed quotation
          </Link>
          <Link href="/sales/applications" className="btn-secondary">Application tracking</Link>
        </div>
      </div>
    </div>
  );
}
