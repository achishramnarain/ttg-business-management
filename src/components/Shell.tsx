import Logo from './Logo';
import NavLinks, { type NavItem } from './NavLinks';
import { supabaseServer } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { ROLE_LABEL, type Role } from '@/lib/auth';

export type { NavItem };

export default function Shell({
  nav,
  name,
  role,
  children
}: {
  nav: NavItem[];
  name: string;
  role: Role;
  children: React.ReactNode;
}) {
  async function signOut() {
    'use server';
    await supabaseServer().auth.signOut();
    redirect('/login');
  }
  return (
    <div className="ttg-shell min-h-screen lg:flex">
      <aside className="ttg-sidebar pt-[env(safe-area-inset-top)] text-white lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0">
        <div className="px-5 py-4">
          <Logo light />
        </div>
        <NavLinks nav={nav} />
      </aside>
      <div className="min-w-0 flex-1">
        <header className="ttg-topbar flex items-center justify-between px-5 py-3">
          <div>
            <p className="text-sm font-semibold">{name}</p>
            <p className="text-xs text-slate-500">{ROLE_LABEL[role]}</p>
          </div>
          <form action={signOut}>
            <button className="btn-secondary">Sign out</button>
          </form>
        </header>
        <main className="ttg-main mx-auto max-w-6xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
