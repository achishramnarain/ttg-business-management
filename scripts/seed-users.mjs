import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    })
);
const {
  NEXT_PUBLIC_SUPABASE_URL: url,
  SUPABASE_SERVICE_ROLE_KEY: key,
  SEED_PASSWORD: password
} = env;
if (!url || !key || !password || password.length < 12) {
  console.error(
    'Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and a SEED_PASSWORD of 12+ characters in .env.local'
  );
  process.exit(1);
}
const admin = createClient(url, key, { auth: { persistSession: false } });

const users = [
  ['admin@ttg.test', 'Alex Admin', 'administrator'],
  ['sales@ttg.test', 'Sam Sales', 'sales_rep'],
  ['credit@ttg.test', 'Cora Credit', 'credit_officer'],
  ['operations@ttg.test', 'Olga Operations', 'operations_manager'],
  ['technician@ttg.test', 'Tom Technician', 'technician'],
  ['accounts@ttg.test', 'Ava Accounts', 'accounts_officer']
];
for (const [email, full_name, role] of users) {
  let id;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) {
    const list = await admin.auth.admin.listUsers({ perPage: 200 });
    id = list.data?.users.find((u) => u.email === email)?.id;
    if (!id) {
      console.error(`Could not create ${email}: ${created.error.message}`);
      continue;
    }
    await admin.auth.admin.updateUserById(id, { password });
  } else id = created.data.user.id;
  const { error } = await admin.from('profiles').upsert({ id, full_name, role, active: true });
  console.log(error ? `FAILED ${email}: ${error.message}` : `ok  ${email}  (${role})`);
}
console.log('Done. Sign in with any email above and the SEED_PASSWORD you chose.');
