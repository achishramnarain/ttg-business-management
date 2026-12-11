const STEPS = ['Customer Info', 'Products', 'Documents', 'Contract'];

export default function Stepper({ current }: { current: 1 | 2 | 3 | 4 }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" aria-label="Progress">
      {STEPS.map((s, i) => {
        const n = i + 1;
        const done = n < current;
        const on = n === current;
        return (
          <li key={s} className="flex items-center gap-2" aria-current={on ? 'step' : undefined}>
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                on
                  ? 'bg-brand text-white'
                  : done
                    ? 'bg-ok text-white'
                    : 'border border-slate-300 bg-white text-slate-500'
              }`}
            >
              {done ? '✓' : n}
            </span>
            <span className={on ? 'font-semibold text-navy-900' : 'text-slate-500'}>{s}</span>
          </li>
        );
      })}
    </ol>
  );
}
