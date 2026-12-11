import Shell from '@/components/Shell';
import { requireRole } from '@/lib/auth';

export default async function TechnicianLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireRole(['technician']);
  return (
    <Shell nav={[{ href: '/technician', label: 'My Installations' }]} name={profile.full_name} role={profile.role}>
      {children}
    </Shell>
  );
}
