import { redirect } from 'next/navigation';
import { supabaseServer } from './supabase/server';

export type Role =
  | 'administrator'
  | 'sales_rep'
  | 'credit_officer'
  | 'operations_manager'
  | 'technician'
  | 'accounts_officer';
export const ROLE_HOME: Record<Role, string> = {
  administrator: '/admin',
  sales_rep: '/sales',
  credit_officer: '/credit',
  operations_manager: '/operations',
  technician: '/technician',
  accounts_officer: '/accounts'
};
export const ROLE_LABEL: Record<Role, string> = {
  administrator: 'Administrator',
  sales_rep: 'Sales Representative',
  credit_officer: 'Credit Officer',
  operations_manager: 'Operations Manager',
  technician: 'Technician',
  accounts_officer: 'Accounts Officer'
};

export async function requireRole(allowed: Role[]) {
  const supabase = supabaseServer();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, full_name, role, active')
    .eq('id', user.id)
    .maybeSingle();
  if (profileError) redirect('/setup?issue=profile');
  if (!profile || !profile.active || !(profile.role in ROLE_HOME)) redirect('/login?error=no-profile');
  if (!allowed.includes(profile.role as Role)) redirect(ROLE_HOME[profile.role as Role]);
  return { supabase, profile: profile as { id: string; full_name: string; role: Role } };
}
