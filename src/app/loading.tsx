export default function Loading() {
  return (
    <div role="status" aria-busy="true" className="mx-auto max-w-6xl space-y-5 p-5 md:p-8">
      <span className="sr-only">Loading TTG business data…</span>
      <div className="ttg-skeleton h-56 rounded-3xl" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <div key={item} className="ttg-skeleton h-36 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {[1, 2].map((item) => (
          <div key={item} className="ttg-skeleton h-56 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
