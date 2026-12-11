'use client';

import { useState } from 'react';
import ProductCatalogue, { type QuotationLine } from '@/components/ProductCatalogue';
import { catalogueItems } from '@/lib/pricing';

export default function CatalogueBrowser() {
  const [selectedItems, setSelectedItems] = useState<QuotationLine[]>([]);
  return (
    <ProductCatalogue
      products={catalogueItems}
      selectedItems={selectedItems}
      onChange={setSelectedItems}
      showQuoteLink
    />
  );
}
