import Shell from '@/components/Shell';
import { requireRole } from '@/lib/auth';

export default async function CreditLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireRole(['credit_officer']);
  return (
    <Shell nav={[{ href: '/credit', label: 'Credit Review' }]} name={profile.full_name} role={profile.role}>
      {children}
    </Shell>
  );
}
