import { redirect } from 'next/navigation';
import Logo from '@/components/Logo';
import { supabaseServer } from '@/lib/supabase/server';

export default function LoginPage({ searchParams }: { searchParams: { error?: string } }) {
  async function signIn(formData: FormData) {
    'use server';
    const supabase = supabaseServer();
    const { error } = await supabase.auth.signInWithPassword({
      email: String(formData.get('email') ?? '').trim(),
      password: String(formData.get('password') ?? '')
    });
    if (error) redirect('/login?error=invalid');
    redirect('/');
  }
  const msg =
    searchParams.error === 'invalid'
      ? 'Email or password is incorrect.'
      : searchParams.error === 'no-profile'
        ? 'Your account has no active TTG profile. Contact an administrator.'
        : null;
  return (
    <div className="ttg-login-page flex min-h-screen items-center justify-center p-5">
      <form action={signIn} className="ttg-login-card w-full max-w-sm space-y-4 rounded-2xl p-8">
        <Logo />
        <h1 className="pt-2 text-xl font-semibold">Sign in</h1>
        {msg && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
            {msg}
          </p>
        )}
        <div>
          <label className="label" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="username"
            className="field"
          />
        </div>
        <div>
          <label className="label" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            className="field"
          />
        </div>
        <button className="btn-primary w-full">Sign in</button>
      </form>
    </div>
  );
}
