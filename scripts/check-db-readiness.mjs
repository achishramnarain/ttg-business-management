import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

async function loadLocalEnv() {
  try {
    const source = await readFile('.env.local', 'utf8');
    for (const line of source.split(/\r?\n/)) {
      const match = line.match(/^([^#=]+)=(.*)$/);
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2].trim();
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

await loadLocalEnv();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !key || url.includes('YOUR-PROJECT-REF') || key.includes('YOUR-ANON-PUBLIC-KEY')) {
  console.error('Supabase configuration is missing. Set the project URL and anon key in .env.local.');
  process.exit(2);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const requiredTables = [
  'profiles',
  'customers',
  'customer_contacts',
  'quotations',
  'quotation_items',
  'tasks',
  'appointments',
  'applications',
  'customer_documents',
  'agreements',
  'signatures',
  'installation_jobs',
  'billing_records',
  'activity_logs',
];

async function reportSchemaChecks() {
  const checks = await Promise.all(
    requiredTables.map(async (table) => {
      const { error } = await supabase.from(table).select('*').limit(0);
      return { table, error };
    }),
  );
  const missing = checks.filter(({ error }) => error?.code === 'PGRST205' || error?.code === '42P01');
  const denied = checks.filter(({ error }) => error?.code === '42501');
  const other = checks.filter(
    ({ error }) => error && !['PGRST205', '42P01', '42501'].includes(error.code ?? ''),
  );
  if (missing.length) {
    console.error(`Tables not exposed by PostgREST: ${missing.map(({ table }) => table).join(', ')}`);
  }
  if (denied.length) {
    console.error(`Tables denied to the anon API role: ${denied.map(({ table }) => table).join(', ')}`);
  }
  if (other.length) {
    console.error(
      `Table probes failed: ${other.map(({ table, error }) => `${table} (${error.code ?? 'unknown'})`).join(', ')}`,
    );
  }
  if (checks.find(({ table }) => table === 'applications')?.error == null) {
    const { error } = await supabase
      .from('applications')
      .select('id, quotations(quotation_no)')
      .limit(0);
    if (error?.code === 'PGRST200') {
      console.error('Relationship not exposed: applications -> quotations (PGRST200)');
    }
  }
}

try {
  const { data, error } = await supabase.rpc('ttg_runtime_status');
  if (error) {
    console.error(`Supabase runtime check failed (${error.code ?? 'unknown'}): ${error.message}`);
    await reportSchemaChecks();
    console.error(
      'Check Supabase migration history before applying SQL. If 0004/0005 are already recorded, reload the PostgREST schema cache. REST checks cannot prove whether a migration file was applied.',
    );
    process.exit(1);
  }
  if (data !== 'ready') {
    console.error(`Supabase schema status: ${String(data)}.`);
    await reportSchemaChecks();
    console.error(
      'Check migration history and apply only missing files; then reload the PostgREST schema cache if needed.',
    );
    process.exit(1);
  }
  console.log('Supabase runtime schema is ready. Sign in with an active TTG profile to use a role workspace.');
} catch (error) {
  if (!(error instanceof Error)) throw error;
  console.error(`Supabase runtime check could not complete: ${error.message}`);
  process.exit(1);
}
