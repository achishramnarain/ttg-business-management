import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { supabaseConfigIssue } from './config';

export function supabaseServer() {
  if (supabaseConfigIssue()) {
    throw new Error('Supabase is not configured. Complete the setup steps before using TTG.');
  }
  const store = cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list: { name: string; value: string; options: CookieOptions }[]) => {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch (error) {
            if (
              error instanceof Error &&
              error.message.includes('Cookies can only be modified in a Server Action or Route Handler')
            ) {
              return;
            }
            throw error;
          }
        }
      }
    }
  );
}
