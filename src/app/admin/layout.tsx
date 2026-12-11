import Shell from '@/components/Shell';
import { requireRole } from '@/lib/auth';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireRole(['administrator']);
  return (
    <Shell nav={[{ href: '/admin', label: 'Administration' }]} name={profile.full_name} role={profile.role}>
      {children}
    </Shell>
  );
}
