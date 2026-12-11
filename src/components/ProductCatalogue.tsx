'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useMemo, useState } from 'react';
import type { CatalogueItem, CataloguePrice, WorkbookCell } from '@/lib/pricing';

export type QuotationLine = {
  catalogueId: string;
  sourcePriceCell: string;
  description: string;
  quantity: number;
  monthlyAmount: string;
  onceOffAmount: string;
};

const money = (amount: number) =>
  `R ${amount.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function shownValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  return String(value);
}

function referenceValue(price: CataloguePrice): string {
  const raw = shownValue(price.value);
  if (price.amount !== null) return money(price.amount);
  return raw;
}

function usableSourcePrices(item: CatalogueItem): CataloguePrice[] {
  return item.prices.filter((price) => price.kind !== 'commission' && price.kind !== 'contract_term');
}

function DetailCells({
  cells,
  internalCells = [],
}: {
  cells: Record<string, WorkbookCell>;
  internalCells?: string[];
}) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {Object.values(cells).map((cell) => (
        <div key={cell.address} className="rounded-lg bg-slate-50 p-2">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {cell.address}
            {internalCells.includes(cell.address) && (
              <span className="ml-1 rounded bg-amber-100 px-1 text-[9px] text-amber-900">
                internal commission · not customer pricing
              </span>
            )}
          </dt>
          <dd className="break-words text-xs font-medium text-navy-900">{shownValue(cell.value)}</dd>
          {cell.formula && <dd className="break-words text-[11px] text-slate-500">={cell.formula}</dd>}
        </div>
      ))}
    </dl>
  );
}

function PriceReferences({ item }: { item: CatalogueItem }) {
  if (item.prices.length === 0) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {item.prices.map((price) => {
        const wholesale = item.priceClass === 'wholesale_partner_cost';
        const commission = price.kind === 'commission';
        const ambiguous = price.classification === 'ambiguous';
        return (
          <div
            key={`${price.cell}-${price.label}`}
            className={`rounded-xl border p-3 ${
              wholesale || ambiguous || commission
                ? 'border-amber-200 bg-amber-50/70'
                : 'border-slate-200 bg-white'
            }`}
          >
            <p className="text-xs font-medium text-slate-600">{price.label}</p>
            <p className="mt-1 break-words text-base font-semibold text-navy-900">
              {referenceValue(price)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">{price.cell}</p>
            {(wholesale || commission || ambiguous) && (
              <p className="mt-1 text-[11px] font-semibold text-amber-800">
                {commission
                  ? 'Agent commission — not customer pricing'
                  : wholesale
                    ? 'Wholesale partner cost — not a sell price'
                    : price.reviewReason ?? 'Confirm value before quoting'}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function totals(items: QuotationLine[]) {
  return items.reduce(
    (result, line) => ({
      monthly:
        result.monthly + (Number(line.monthlyAmount) || 0) * (Number(line.quantity) || 0),
      onceOff:
        result.onceOff + (Number(line.onceOffAmount) || 0) * (Number(line.quantity) || 0),
    }),
    { monthly: 0, onceOff: 0 },
  );
}

export default function ProductCatalogue({
  products,
  selectedItems,
  onChange,
  showQuoteLink = false,
}: {
  products: CatalogueItem[];
  selectedItems: QuotationLine[];
  onChange: (items: QuotationLine[]) => void;
  showQuoteLink?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All categories');
  const categories = useMemo(
    () => Array.from(new Set(products.map((product) => product.category))).sort(),
    [products],
  );
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return products.filter((item) => {
      const categoryMatches = category === 'All categories' || item.category === category;
      const matches =
        !needle ||
        [item.name, item.category, item.service, item.source.sectionHeading, item.source.sheet]
          .join(' ')
          .toLocaleLowerCase()
          .includes(needle) ||
        Object.values(item.attributes).join(' ').toLocaleLowerCase().includes(needle) ||
        item.prices
          .map((price) => `${price.label} ${String(price.value ?? '')} ${price.reviewReason ?? ''}`)
          .join(' ')
          .toLocaleLowerCase()
          .includes(needle);
      return categoryMatches && matches;
    });
  }, [products, query, category]);
  const groups = useMemo(
    () =>
      categories
        .filter((name) => category === 'All categories' || category === name)
        .map((name) => ({
          name,
          products: filtered.filter((product) => product.category === name),
        }))
        .filter((group) => group.products.length > 0),
    [categories, category, filtered],
  );
  const selectedIds = new Set(selectedItems.map((item) => item.catalogueId));
  const currentTotals = totals(selectedItems);
  const lineFor = (id: string) => selectedItems.find((item) => item.catalogueId === id);

  function addProduct(product: CatalogueItem) {
    const reference = usableSourcePrices(product).find(
      (price) => price.classification !== 'ambiguous',
    ) ?? usableSourcePrices(product)[0];
    if (!reference) return;
    onChange([
      ...selectedItems,
      {
        catalogueId: product.id,
        sourcePriceCell: reference.cell,
        description: product.name,
        quantity: 1,
        monthlyAmount: '',
        onceOffAmount: '',
      },
    ]);
  }

  function updateLine(id: string, changes: Partial<QuotationLine>) {
    onChange(selectedItems.map((item) => (item.catalogueId === id ? { ...item, ...changes } : item)));
  }

  function removeLine(id: string) {
    onChange(selectedItems.filter((item) => item.catalogueId !== id));
  }

  return (
    <div className="space-y-5">
      <section className="ttg-catalogue-hero overflow-hidden rounded-3xl p-5 text-white shadow-xl sm:p-8">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-5">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-100">
              TTG · connected business
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              Service catalogue
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-blue-50">
              Browse real products and service plans from the TTG pricing workbook. Add options to
              a quote, select a source rate and enter the approved customer selling price.
            </p>
          </div>
          <div className="ttg-catalogue-hero-mark">
            <Image src="/ttg-logo.png" alt="TTG logo" width={128} height={80} className="h-full w-full rounded-[1.4rem] object-cover" />
          </div>
        </div>
        <div className="relative z-10 mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="ttg-catalogue-stat">
            <p className="text-2xl font-bold">{products.length}</p>
            <p className="text-xs text-blue-100">source-backed offers</p>
          </div>
          <div className="ttg-catalogue-stat">
            <p className="text-2xl font-bold">{categories.length}</p>
            <p className="text-xs text-blue-100">service categories</p>
          </div>
          <div className="ttg-catalogue-stat col-span-2">
            <p className="text-sm font-semibold">Every rate stays tied to its source row</p>
            <p className="text-xs text-blue-100">Wholesale and unclear values are clearly marked</p>
          </div>
        </div>
      </section>

      <section aria-label="Search and filter the catalogue" className="ttg-catalogue-filters">
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor="catalogue-search">
            Find a product or service
          </label>
          <input
            id="catalogue-search"
            className="field"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Try fibre, 5G, CCTV, VoIP, printer…"
          />
        </div>
        <div className="min-w-0 sm:w-64">
          <label className="label" htmlFor="catalogue-category">
            Service category
          </label>
          <select
            id="catalogue-category"
            className="field"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option>All categories</option>
            {categories.map((name) => <option key={name}>{name}</option>)}
          </select>
        </div>
        <p className="self-end pb-3 text-xs text-slate-500" aria-live="polite">
          {filtered.length} matching offers
        </p>
      </section>

      {groups.length === 0 ? (
        <div className="panel text-sm text-slate-500">No services match your search.</div>
      ) : (
        <div className="space-y-8">
          {groups.map((group) => (
            <section key={group.name} className="space-y-3">
              <header className="flex items-end justify-between gap-3 border-b border-slate-200 pb-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand">
                    TTG services
                  </p>
                  <h2 className="text-xl font-bold text-navy-900">{group.name}</h2>
                </div>
                <span className="badge bg-blue-50 text-brand">{group.products.length} offers</span>
              </header>
              <div className="grid gap-4 xl:grid-cols-2">
                {group.products.map((product) => {
                  const selected = selectedIds.has(product.id);
                  const line = lineFor(product.id);
                  const selectablePrices = usableSourcePrices(product);
                  return (
                    <article
                      key={product.id}
                      className={`ttg-catalogue-card ${selected ? 'ttg-catalogue-card-selected' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="badge bg-brand-light text-brand">{product.category}</span>
                          <h3 className="mt-2 break-words text-lg font-bold text-navy-900">
                            {product.name}
                          </h3>
                          <p className="mt-1 text-sm text-slate-600">{product.service}</p>
                        </div>
                        <button
                          type="button"
                          className={selected ? 'btn-secondary shrink-0' : 'btn-primary shrink-0'}
                          onClick={() => (selected ? removeLine(product.id) : addProduct(product))}
                          disabled={!selected && selectablePrices.length === 0}
                        >
                          {selected ? 'Remove' : 'Add to quote'}
                        </button>
                      </div>
                      {Object.values(product.attributes).some(Boolean) && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {Object.entries(product.attributes)
                            .filter(([, value]) => value)
                            .map(([key, value]) => (
                              <span key={key} className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">
                                {key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}: {value}
                              </span>
                            ))}
                        </div>
                      )}
                      <div className="mt-4">
                        <PriceReferences item={product} />
                      </div>
                      <details className="mt-3 border-t border-slate-100 pt-3">
                        <summary className="cursor-pointer text-xs font-semibold text-brand">
                          Source: {product.source.sheet} · row {product.source.row} ·{' '}
                          {product.source.sectionHeading}
                        </summary>
                        <div className="mt-3 space-y-3">
                          {product.source.contextNotes.map((note) => (
                            <div key={`note-${note.row}`}>
                              <p className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                                Section note · row {note.row}
                              </p>
                              <DetailCells cells={note.cells} />
                            </div>
                          ))}
                          <DetailCells
                            cells={product.source.cells}
                            internalCells={product.prices
                              .filter((price) => price.kind === 'commission')
                              .map((price) => price.cell)}
                          />
                        </div>
                      </details>
                      {line && (
                        <div className="ttg-line-editor mt-4 space-y-3">
                          <div>
                            <label className="label" htmlFor={`source-price-${product.id}`}>
                              Workbook price reference
                            </label>
                            <select
                              className="field"
                              id={`source-price-${product.id}`}
                              value={line.sourcePriceCell}
                              onChange={(event) => updateLine(product.id, { sourcePriceCell: event.target.value })}
                            >
                              {selectablePrices.map((price) => (
                                <option key={price.cell} value={price.cell}>
                                  {price.label} · {shownValue(price.value)} · {price.cell}
                                  {price.classification === 'wholesale_partner_cost' ? ' · Wholesale cost' : ''}
                                  {price.classification === 'ambiguous' ? ' · Confirm before using' : ''}
                                </option>
                              ))}
                            </select>
                            {product.priceClass === 'wholesale_partner_cost' && (
                              <p className="mt-1 text-xs font-semibold text-amber-800">
                                This workbook sheet contains wholesale partner costs only. Do not copy
                                its rate into the quote as retail; confirm an approved TTG selling price.
                              </p>
                            )}
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                              <label className="label" htmlFor={`sell-monthly-${product.id}`}>
                                Customer monthly sell price (ZAR)
                              </label>
                              <input
                                id={`sell-monthly-${product.id}`}
                                className="field"
                                type="number"
                                min="0"
                                step="0.01"
                                value={line.monthlyAmount}
                                onChange={(event) => updateLine(product.id, { monthlyAmount: event.target.value })}
                                placeholder="Enter approved sell price"
                                inputMode="decimal"
                              />
                            </div>
                            <div>
                              <label className="label" htmlFor={`sell-onceoff-${product.id}`}>
                                Customer once-off sell price (ZAR)
                              </label>
                              <input
                                id={`sell-onceoff-${product.id}`}
                                className="field"
                                type="number"
                                min="0"
                                step="0.01"
                                value={line.onceOffAmount}
                                onChange={(event) => updateLine(product.id, { onceOffAmount: event.target.value })}
                                placeholder="Enter approved sell price"
                                inputMode="decimal"
                              />
                            </div>
                          </div>
                          <div className="flex items-end justify-between gap-3">
                            <div className="w-36">
                              <label className="label" htmlFor={`quantity-${product.id}`}>Quantity</label>
                              <input
                                id={`quantity-${product.id}`}
                                className="field"
                                type="number"
                                min="1"
                                max="1000"
                                step="1"
                                value={line.quantity}
                                onChange={(event) => updateLine(product.id, {
                                  quantity: Math.min(1000, Math.max(1, Number(event.target.value) || 1)),
                                })}
                                inputMode="numeric"
                              />
                            </div>
                            <p className="text-right text-sm font-semibold text-navy-900">
                              {money((Number(line.monthlyAmount) || 0) * line.quantity)}/mo
                              <span className="block text-xs font-normal text-slate-500">
                                {money((Number(line.onceOffAmount) || 0) * line.quantity)} once-off
                              </span>
                            </p>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <aside className="ttg-catalogue-summary" aria-live="polite">
        <div className="min-w-0">
          <p className="font-bold text-white">
            Quote builder <span className="text-blue-200">· {selectedItems.length} item(s)</span>
          </p>
          <p className="mt-1 text-sm text-blue-100">
            {money(currentTotals.monthly)} monthly
            <span className="mx-2 text-blue-300">+</span>
            {money(currentTotals.onceOff)} once-off
          </p>
        </div>
        {showQuoteLink && selectedItems.length > 0 ? (
          <Link
            className="btn-primary shrink-0 bg-white text-navy-900 hover:bg-blue-50"
            href={`/sales/quotes/new?items=${encodeURIComponent(JSON.stringify(selectedItems))}`}
          >
            Continue quotation
          </Link>
        ) : showQuoteLink ? (
          <Link className="btn-secondary shrink-0" href="/sales/quotes/new">
            Start quotation
          </Link>
        ) : null}
      </aside>
    </div>
  );
}
