import Shell from '@/components/Shell';
import { requireRole } from '@/lib/auth';

const NAV = [
  { href: '/sales', label: 'Home' },
  { href: '/sales/customers', label: 'Customers' },
  { href: '/sales/new', label: 'New Customer' },
  { href: '/sales/pricing', label: 'Pricing Catalogue' },
  { href: '/sales/quotes', label: 'Quotes' },
  { href: '/sales/quotes/new', label: 'New Quotation' },
  { href: '/sales/tasks', label: 'My Tasks' },
  { href: '/sales/appointments', label: 'Appointments' },
  { href: '/sales/applications', label: 'Application Tracking' }
];

export default async function SalesLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireRole(['sales_rep']);
  return (
    <Shell nav={NAV} name={profile.full_name} role={profile.role}>
      {children}
    </Shell>
  );
}
