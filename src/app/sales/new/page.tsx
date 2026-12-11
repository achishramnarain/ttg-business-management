import { redirect } from 'next/navigation';
import CustomerForm, { type FormState } from '@/components/CustomerForm';
import { requireRole } from '@/lib/auth';
import { customerSchema } from '@/lib/validation';
import Stepper from '@/components/Stepper';

export default async function NewCustomerPage() {
  await requireRole(['sales_rep']);
  async function create(_prev: FormState, formData: FormData): Promise<FormState> {
    'use server';
    const { supabase } = await requireRole(['sales_rep']);
    const parsed = customerSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const i of parsed.error.issues) errors[String(i.path[0])] = i.message;
      return { errors };
    }
    const v = parsed.data;
    const { data: customerId, error } = await supabase.rpc('create_customer_with_contact', {
      p_company_name: v.company_name,
      p_registration_number: v.registration_number,
      p_vat_number: v.vat_number || null,
      p_industry: v.industry,
      p_physical_address: v.physical_address,
      p_contact_name: v.contact_name,
      p_contact_email: v.contact_email,
      p_contact_telephone: v.contact_telephone
    });
    if (error || !customerId) return { message: 'The customer and contact could not be saved. Please try again.' };
    redirect(`/sales/customers/${customerId}`);
  }
  return (
    <div className="space-y-4">
      <Stepper current={1} />
      <h1 className="text-2xl font-semibold">Customer information</h1>
      <CustomerForm action={create} />
    </div>
  );
}
