import Link from 'next/link';
import Logo from '@/components/Logo';
import { isSupabaseConnectivityError, supabaseConfigIssue } from '@/lib/supabase/config';
import { supabaseServer } from '@/lib/supabase/server';
import { inspectRuntimeReadiness } from '@/lib/runtime-readiness';

type SetupIssue = 'missing' | 'invalid' | 'connection' | 'migrations' | 'profile';

const issueCopy: Record<Exclude<SetupIssue, 'missing' | 'invalid'>, { title: string; detail: string }> = {
  connection: {
    title: 'Supabase could not be reached',
    detail:
      'Check that the Supabase project is online and the URL/key in .env.local are correct, then retry.',
  },
  migrations: {
    title: 'Database setup is incomplete',
    detail:
      'The required TTG tables, permissions, relationships, or PostgREST schema cache are not ready yet. Check migration history and apply only missing migrations in order.',
  },
  profile: {
    title: 'Your TTG profile could not be loaded',
    detail:
      'Confirm the profiles migration is applied and that this Supabase Auth user has an active TTG profile.',
  },
};

export default async function SetupPage({
  searchParams,
}: {
  searchParams: { issue?: string };
}) {
  const configIssue = supabaseConfigIssue();
  const validIssue = ['connection', 'migrations', 'profile'].includes(searchParams.issue ?? '')
    ? (searchParams.issue as Exclude<SetupIssue, 'missing' | 'invalid'>)
    : null;
  let runtime: Awaited<ReturnType<typeof inspectRuntimeReadiness>> | null = null;
  let runtimeError: string | null = null;

  if (!configIssue) {
    try {
      runtime = await inspectRuntimeReadiness(supabaseServer());
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      runtimeError = isSupabaseConnectivityError(error) ? 'connection' : 'migrations';
    }
  }

  const issue =
    configIssue === 'missing' || configIssue === 'invalid'
      ? configIssue
      : runtime?.ready
        ? validIssue === 'profile'
          ? 'profile'
          : null
        : validIssue ??
          (runtimeError === 'connection' ? 'connection' : runtimeError ? 'migrations' : null);
  const summary =
    issue === 'missing'
      ? {
          title: 'Connect TTG to Supabase',
          detail: 'Add your Supabase project URL and public anon key to .env.local.',
        }
      : issue === 'invalid'
        ? {
            title: 'Check the Supabase URL',
            detail: 'The project URL must be a valid Supabase HTTPS URL (or localhost for development).',
          }
        : issue
          ? issueCopy[issue]
          : runtime?.ready
            ? {
                title: 'Database is ready',
                detail: 'The TTG schema and API are available. Sign in with an active TTG profile.',
              }
            : {
                title: 'Checking TTG setup',
                detail: 'The database readiness check did not return a ready status.',
              };

  return (
    <main className="ttg-setup-page">
      <section className="ttg-setup-card">
        <Logo />
        <p className="ttg-eyebrow">TTG BUSINESS · SYSTEM CHECK</p>
        <h1>{summary.title}</h1>
        <p className="ttg-setup-copy">{summary.detail}</p>
        <div className={`ttg-setup-status ${runtime?.ready ? 'is-ready' : 'is-pending'}`}>
          <span className="ttg-status-dot" />
          {configIssue
            ? 'Supabase configuration required'
            : runtime?.ready
              ? 'Supabase schema ready'
              : 'Database migrations or schema cache need attention'}
        </div>
        {runtime && !runtime.ready && (
          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <h2 className="font-semibold">Live API checks</h2>
            <p className="mt-1">
              Read-only checks show what PostgREST currently exposes. They cannot distinguish an
              unapplied SQL migration from an applied migration with a stale API cache; confirm the
              migration history in the Supabase Dashboard before applying SQL.
            </p>
            <ul className="mt-3 space-y-1">
              {runtime.rpc !== 'ready' && (
                <li>
                  <strong>0005 readiness RPC:</strong>{' '}
                  {runtime.rpc === 'unavailable'
                    ? `not available through PostgREST${runtime.rpcError ? ` (${runtime.rpcError})` : ''}`
                    : 'available, but reports schema_update_required'}.
                </li>
              )}
              {runtime.tables.filter((table) => table.status !== 'available').map((table) => (
                <li key={table.table}>
                  <strong>{table.table}:</strong>{' '}
                  {table.status === 'missing'
                    ? `not exposed by PostgREST${table.code ? ` (${table.code})` : ''}`
                    : table.status === 'permission_denied'
                      ? `read permission denied${table.code ? ` (${table.code})` : ''}`
                      : `probe failed${table.code ? ` (${table.code})` : ''}`}
                </li>
              ))}
              {runtime.quotationRelation !== 'available' &&
                runtime.quotationRelation !== 'not_checked' && (
                  <li>
                    <strong>applications → quotations relationship:</strong> not exposed by
                    PostgREST (PGRST200).
                  </li>
                )}
            </ul>
            <p className="mt-3">
              <strong>0004:</strong> confirm whether the migration is in migration history. If not,
              apply <code>supabase/migrations/0004_commercial_workflows.sql</code>. If it is
              recorded, reload the PostgREST schema cache. Then do the same for{' '}
              <code>0005_runtime_readiness.sql</code> and retry the check.
            </p>
          </div>
        )}
        {(!runtime?.ready || issue) && (
          <div className="ttg-setup-steps">
            <h2>Setup checklist</h2>
            <ol>
              <li>Copy <code>.env.example</code> to <code>.env.local</code> and set the Supabase URL and anon key.</li>
              <li>
                On a new project, apply <code>supabase/migrations/0001_schema.sql</code> through{' '}
                <code>0005_runtime_readiness.sql</code> in order. On an existing project, check its
                migration history and apply only missing files. Confirm the result with the live
                checks above and <code>npm run db:check</code>.
              </li>
              <li>Provision an Auth user with an active TTG profile, then reload this page.</li>
            </ol>
            <p>
              New users can be provisioned locally with <code>npm run seed:users</code> after setting
              a disposable seed password and service-role key. Do not expose the service-role key in
              the browser or Android package.
            </p>
          </div>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/setup" className="btn-primary">
            Retry setup check
          </Link>
          {runtime?.ready && (
            <Link href="/login" className="btn-secondary">
              Go to sign in
            </Link>
          )}
        </div>
      </section>
    </main>
  );
}
