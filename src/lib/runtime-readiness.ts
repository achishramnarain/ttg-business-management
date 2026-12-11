import type { SupabaseClient } from '@supabase/supabase-js';

const REQUIRED_TABLES = [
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
] as const;

export type RuntimeTableCheck = {
  table: string;
  status: 'available' | 'missing' | 'permission_denied' | 'error';
  code: string | null;
};

export async function inspectRuntimeReadiness(
  supabase: SupabaseClient,
) {
  const runtime = await supabase.rpc('ttg_runtime_status');
  if (!runtime.error && runtime.data === 'ready') {
    return {
      ready: true,
      rpc: 'ready' as const,
      rpcError: null,
      tables: [] as RuntimeTableCheck[],
      quotationRelation: 'available' as const,
    };
  }

  const tables = await Promise.all(
    REQUIRED_TABLES.map(async (table): Promise<RuntimeTableCheck> => {
      const { error } = await supabase.from(table).select('*').limit(0);
      if (!error) return { table, status: 'available', code: null };
      if (error.code === 'PGRST205' || error.code === '42P01') {
        return { table, status: 'missing', code: error.code };
      }
      if (error.code === '42501') {
        return { table, status: 'permission_denied', code: error.code };
      }
      return { table, status: 'error', code: error.code ?? null };
    }),
  );
  const tablesAvailable = tables
    .filter((table) => table.status === 'available')
    .map((table) => table.table);

  let quotationRelation: 'available' | 'missing' | 'not_checked' = 'not_checked';
  if (tablesAvailable.includes('applications')) {
    const { error } = await supabase
      .from('applications')
      .select('id, quotations(quotation_no)')
      .limit(0);
    quotationRelation = error?.code === 'PGRST200' ? 'missing' : error ? 'not_checked' : 'available';
  }

  return {
    ready: false,
    rpc: runtime.error ? 'unavailable' as const : 'not_ready' as const,
    rpcError: runtime.error?.code ?? null,
    tables,
    quotationRelation,
  };
}
