import { z } from 'zod';

export const customerSchema = z.object({
  company_name: z.string().trim().min(2, 'Enter the company name').max(200),
  registration_number: z
    .string()
    .trim()
    .regex(/^\d{4}\/\d{6}\/\d{2}$/, 'Use the format 2020/123456/07'),
  vat_number: z
    .string()
    .trim()
    .regex(/^(\d{10})?$/, 'VAT number must be 10 digits (or leave blank)')
    .optional()
    .or(z.literal('')),
  industry: z.string().trim().min(2, 'Enter the industry').max(100),
  physical_address: z.string().trim().min(8, 'Enter the full physical address').max(500),
  contact_name: z.string().trim().min(2, 'Enter the contact person’s full name').max(150),
  contact_email: z.string().trim().email('Enter a valid email address').max(200),
  contact_telephone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{9,18}$/, 'Enter a valid telephone number')
});

export const DOC_TYPES = [
  { key: 'id_document', label: 'ID document' },
  { key: 'cipc_registration', label: 'Company registration certificate (CIPC)' },
  { key: 'proof_of_address', label: 'Proof of address' },
  { key: 'bank_confirmation', label: 'Bank confirmation letter' }
] as const;
export const ALLOWED_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png'
};
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
