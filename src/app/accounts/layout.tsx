import Shell from '@/components/Shell';
import { requireRole } from '@/lib/auth';

export default async function AccountsLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireRole(['accounts_officer']);
  return (
    <Shell nav={[{ href: '/accounts', label: 'Billing Readiness' }]} name={profile.full_name} role={profile.role}>
      {children}
    </Shell>
  );
}
