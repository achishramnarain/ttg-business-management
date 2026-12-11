import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import { ROLE_HOME, type Role } from '@/lib/auth';

export default async function Home() {
  const supabase = supabaseServer();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: p, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();
  if (error) redirect('/setup?issue=profile');
  if (!p || !(p.role in ROLE_HOME)) redirect('/login?error=no-profile');
  redirect(ROLE_HOME[p.role as Role]);
}
