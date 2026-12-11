'use client';

export default function ApplicationError({
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="panel mx-auto max-w-xl space-y-3">
      <h1 className="text-xl font-semibold">This page could not be loaded</h1>
      <p className="text-sm text-slate-600">
        The request failed. Your saved business records have not been changed by this screen.
      </p>
      <button className="btn-primary" onClick={() => reset()}>
        Try again
      </button>
    </div>
  );
}
