'use client';

import { useMemo, useState } from 'react';

export type PricingReviewItem = {
  sheet: string;
  row: number;
  column: string;
  cell: string;
  value: string;
  reason: string;
  products: string[];
  reviewType: 'source_value' | 'context_note';
};

export default function PricingReviewQueue({ items }: { items: PricingReviewItem[] }) {
  const [query, setQuery] = useState('');
  const [sheet, setSheet] = useState('All worksheets');
  const sheets = useMemo(() => Array.from(new Set(items.map((item) => item.sheet))), [items]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return items.filter((item) => {
      if (sheet !== 'All worksheets' && item.sheet !== sheet) return false;
      return (
        !needle ||
        [item.sheet, item.cell, item.value, item.reason, ...item.products]
          .join(' ')
          .toLocaleLowerCase()
          .includes(needle)
      );
    });
  }, [items, query, sheet]);

  return (
    <section className="ttg-review-queue">
      <header className="ttg-review-head">
        <div>
          <p className="ttg-review-kicker">SOURCE REVIEW QUEUE</p>
          <h2>{items.length} source records need human review</h2>
          <p>
            Values and contextual installation/contract notes are preserved verbatim. None are
            converted into customer sell prices until TTG confirms the source and applicability.
          </p>
        </div>
        <span className="ttg-review-count">{items.length}<small>open</small></span>
      </header>
      <div className="ttg-review-filters">
        <label className="min-w-0 flex-1">
          <span className="label">Search review items</span>
          <input
            className="field"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search values, reason, product, or cell"
          />
        </label>
        <label className="min-w-0 sm:w-64">
          <span className="label">Worksheet</span>
          <select className="field" value={sheet} onChange={(event) => setSheet(event.target.value)}>
            <option>All worksheets</option>
            {sheets.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <p className="self-end pb-3 text-xs text-slate-500" aria-live="polite">
          {filtered.length} of {items.length} unresolved
        </p>
      </div>
      {filtered.length === 0 ? (
        <div className="ttg-review-empty">No review items match these filters.</div>
      ) : (
        <ul className="ttg-review-list">
          {filtered.map((item) => (
            <li key={`${item.sheet}-${item.cell}`} className="ttg-review-item">
              <span className="ttg-review-alert" aria-hidden="true">!</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <strong>{item.sheet}</strong>
                  <span className="ttg-review-cell">{item.cell} · row {item.row}</span>
                  <span className="ttg-review-open">
                    {item.reviewType === 'context_note' ? 'Confirm applicability' : 'Needs review'}
                  </span>
                </div>
                {item.products.length > 0 && (
                  <p className="mt-1 text-xs text-slate-600">
                    {item.products.join(' · ')}
                  </p>
                )}
                <p className="mt-1 break-words text-sm font-semibold text-navy-900">
                  Source value: <span className="font-mono">{item.value || '(no cached formula value)'}</span>
                </p>
                <p className="mt-1 text-xs text-amber-900">{item.reason}</p>
                <p className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Next action: {item.reviewType === 'context_note'
                    ? 'confirm whether this source note applies to the listed offers; do not treat it as a sell price.'
                    : 'confirm with the TTG pricing owner; enter approved customer sell price separately.'}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
