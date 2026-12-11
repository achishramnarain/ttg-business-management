'use client';

import { useState } from 'react';
import ProductCatalogue, { type QuotationLine } from '@/components/ProductCatalogue';
import { catalogueItems } from '@/lib/pricing';

type Customer = { id: string; customer_no: string; company_name: string; industry: string };

export default function QuotationBuilder({
  customers,
  initialItems,
  action,
  defaultCustomerId = '',
}: {
  customers: Customer[];
  initialItems: QuotationLine[];
  action: (formData: FormData) => void | Promise<void>;
  defaultCustomerId?: string;
}) {
  const [items, setItems] = useState(initialItems);

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="items_json" value={JSON.stringify(items)} />
      <section className="ttg-quote-settings">
        <div>
          <label className="label" htmlFor="customer_id">Customer</label>
          <select
            className="field"
            id="customer_id"
            name="customer_id"
            required
            defaultValue={defaultCustomerId}
          >
            <option value="" disabled>Select an existing customer</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.company_name} · {customer.customer_no}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="contract_term_months">Contract term</label>
          <select className="field" id="contract_term_months" name="contract_term_months" defaultValue="36">
            {[0, 12, 24, 36, 60].map((months) => (
              <option key={months} value={months}>
                {months === 0 ? 'Month-to-month (rolling)' : `${months} months`}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="label" htmlFor="notes">Quotation notes</label>
          <textarea id="notes" name="notes" className="field min-h-20" maxLength={2000} />
        </div>
      </section>
      <ProductCatalogue products={catalogueItems} selectedItems={items} onChange={setItems} />
      <div className="flex flex-wrap justify-between gap-3">
        <a href="/sales/quotes" className="btn-secondary">Cancel</a>
        <button className="btn-primary" disabled={items.length === 0}>
          Save quotation and start application
        </button>
      </div>
    </form>
  );
}
