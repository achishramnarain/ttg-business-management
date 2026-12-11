'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export type NavItem = { href: string; label: string };

export default function NavLinks({ nav }: { nav: NavItem[] }) {
  const pathname = usePathname();
  const longest = nav
    .filter((n) => pathname === n.href || pathname.startsWith(n.href + '/'))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <nav
      aria-label="Main"
      className="ttg-nav flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible lg:pb-4"
    >
      {nav.map((n) => {
        const active = longest?.href === n.href;
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? 'page' : undefined}
            className={`ttg-nav-link whitespace-nowrap rounded-lg px-3 py-3 text-sm ${
              active
                ? 'is-active'
                : ''
            }`}
          >
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}
