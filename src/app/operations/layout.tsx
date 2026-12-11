import Shell from '@/components/Shell';
import { requireRole } from '@/lib/auth';

export default async function OperationsLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireRole(['operations_manager']);
  return (
    <Shell nav={[{ href: '/operations', label: 'Installation Scheduling' }]} name={profile.full_name} role={profile.role}>
      {children}
    </Shell>
  );
}
