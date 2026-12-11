'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

type DataError = { code?: string | null; message?: string | null };

function messageFor(error: DataError): string {
  if (error.code === 'PGRST205') {
    return 'This table is not exposed by the live API yet. Check whether migration 0004_commercial_workflows.sql is recorded; apply it if missing, then reload the PostgREST schema cache.';
  }
  if (error.code === 'PGRST200') {
    return 'The application-to-quotation relationship is not exposed by the live API. Check migration 0004_commercial_workflows.sql and refresh the PostgREST schema cache.';
  }
  if (error.code === 'PGRST202') {
    return 'The runtime readiness function is not exposed by the live API. Check migration 0005_runtime_readiness.sql and refresh the PostgREST schema cache.';
  }
  if (error.code === 'PGRST204') {
    return 'A required column is not exposed by the live API. Check the relevant TTG migration and refresh the PostgREST schema cache.';
  }
  if (error.code === '42501') {
    return 'This role does not currently have permission to read this data. Check the user profile and row-level access policies.';
  }
  return 'The database returned an error while loading this view. The records have not been treated as an empty result.';
}

export default function DataLoadError({
  title,
  error,
  retryHref,
}: {
  title: string;
  error: DataError;
  retryHref: string;
}) {
  const router = useRouter();
  return (
    <section className="ttg-data-error" role="alert">
      <div className="ttg-data-error-icon" aria-hidden="true">!</div>
      <div className="min-w-0 flex-1">
        <h2>{title}</h2>
        <p>{messageFor(error)}</p>
        {error.code && <p className="ttg-error-code">Database error: {error.code}</p>}
      </div>
      <button
        type="button"
        className="btn-secondary shrink-0"
        onClick={() => {
          if (window.location.pathname === retryHref) router.refresh();
          else router.push(retryHref);
        }}
        aria-label={`Retry loading ${title.toLowerCase()}`}
      >
        Retry
      </button>
      <Link href="/setup" className="ttg-setup-link shrink-0">
        Setup status
      </Link>
    </section>
  );
}
