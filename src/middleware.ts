import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConnectivityError, supabaseConfigIssue } from '@/lib/supabase/config';

export async function middleware(request: NextRequest) {
  if (request.nextUrl.pathname === '/setup') return NextResponse.next();
  const configIssue = supabaseConfigIssue();
  if (configIssue) {
    return NextResponse.redirect(new URL(`/setup?issue=${configIssue}`, request.url));
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list: { name: string; value: string; options: CookieOptions }[]) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        }
      }
    }
  );
  let user;
  try {
    const result = await supabase.auth.getUser();
    if (result.error && isSupabaseConnectivityError(result.error)) {
      return NextResponse.redirect(new URL('/setup?issue=connection', request.url));
    }
    user = result.data.user;
  } catch (error) {
    if (isSupabaseConnectivityError(error)) {
      return NextResponse.redirect(new URL('/setup?issue=connection', request.url));
    }
    throw error;
  }
  if (!user && !request.nextUrl.pathname.startsWith('/login')) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  return response;
}
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icons/|ttg-logo\\.png$).*)']
};
