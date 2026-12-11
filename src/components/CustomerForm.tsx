'use client';
import { useFormState, useFormStatus } from 'react-dom';
import Link from 'next/link';

export type FormState = { errors?: Record<string, string>; message?: string };
const FIELDS: {
  name: string;
  label: string;
  type?: string;
  section: 'company' | 'contact';
  required?: boolean;
  hint?: string;
}[] = [
  { name: 'company_name', label: 'Company name', section: 'company', required: true },
  {
    name: 'registration_number',
    label: 'Company registration number',
    section: 'company',
    required: true,
    hint: 'e.g. 2020/123456/07'
  },
  { name: 'vat_number', label: 'VAT number', section: 'company', hint: '10 digits, optional' },
  { name: 'industry', label: 'Industry', section: 'company', required: true },
  { name: 'physical_address', label: 'Physical address', section: 'company', required: true },
  { name: 'contact_name', label: 'Full name', section: 'contact', required: true },
  {
    name: 'contact_email',
    label: 'Email address',
    type: 'email',
    section: 'contact',
    required: true
  },
  {
    name: 'contact_telephone',
    label: 'Telephone number',
    type: 'tel',
    section: 'contact',
    required: true
  }
];

function Next() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="btn-primary">
      {pending ? 'Saving\u2026' : 'Next'}
    </button>
  );
}

export default function CustomerForm({
  action
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
}) {
  const [state, formAction] = useFormState(action, {} as FormState);
  const group = (s: 'company' | 'contact') =>
    FIELDS.filter((f) => f.section === s).map((f) => (
      <div key={f.name} className={f.name === 'physical_address' ? 'md:col-span-2' : ''}>
        <label className="label" htmlFor={f.name}>
          {f.label}
          {f.required && <span className="text-bad"> *</span>}
        </label>
        <input
          id={f.name}
          name={f.name}
          type={f.type ?? 'text'}
          className="field"
          aria-invalid={!!state.errors?.[f.name]}
          aria-describedby={`${f.name}-msg`}
        />
        <p
          id={`${f.name}-msg`}
          className={`mt-1 text-xs ${state.errors?.[f.name] ? 'text-bad' : 'text-slate-500'}`}
        >
          {state.errors?.[f.name] ?? f.hint ?? ''}
        </p>
      </div>
    ));
  return (
    <form action={formAction} className="space-y-6">
      {state.message && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-bad">
          {state.message}
        </p>
      )}
      <section className="panel">
        <h2 className="mb-4 font-semibold">Company information</h2>
        <div className="grid gap-4 md:grid-cols-2">{group('company')}</div>
      </section>
      <section className="panel">
        <h2 className="mb-4 font-semibold">Contact person</h2>
        <div className="grid gap-4 md:grid-cols-2">{group('contact')}</div>
      </section>
      <div className="flex flex-wrap justify-between gap-3">
        <Link href="/sales" className="btn-secondary">
          Back
        </Link>
        <div className="flex gap-3">
          <Link href="/sales" className="btn-secondary">
            Cancel
          </Link>
          <Next />
        </div>
      </div>
    </form>
  );
}
