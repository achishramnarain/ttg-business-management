const STYLE: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-700',
  awaiting_signature: 'bg-amber-100 text-amber-800',
  pending_credit: 'bg-amber-100 text-amber-800',
  under_review: 'bg-amber-100 text-amber-800',
  info_required: 'bg-amber-100 text-amber-800',
  approved: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
  scheduled: 'bg-brand-light text-brand-dark',
  in_progress: 'bg-brand-light text-brand-dark',
  installed: 'bg-green-100 text-green-800',
  billing_active: 'bg-green-100 text-green-800'
};
export default function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`badge ${STYLE[status] ?? 'bg-slate-100 text-slate-700'}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}
