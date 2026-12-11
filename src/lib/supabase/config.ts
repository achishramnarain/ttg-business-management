export function supabaseConfigIssue(): 'missing' | 'invalid' | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key || url.includes('YOUR-PROJECT-REF') || key.includes('YOUR-ANON-PUBLIC-KEY')) {
    return 'missing';
  }
  try {
    const parsed = new URL(url);
    if (
      !['https:', 'http:'].includes(parsed.protocol) ||
      (parsed.protocol === 'http:' &&
        parsed.hostname !== 'localhost' &&
        parsed.hostname !== '127.0.0.1')
    ) {
      return 'invalid';
    }
  } catch {
    return 'invalid';
  }
  return null;
}

export function isSupabaseConnectivityError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /fetch failed|failed to fetch|network|timeout|ECONN|ENOTFOUND|EAI_AGAIN/i.test(
    error.message,
  );
}
