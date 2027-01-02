export function Pager({
  page,
  totalPages,
  first,
  last,
  onPage,
}: {
  page: number;
  totalPages: number;
  first: boolean;
  last: boolean;
  onPage: (page: number) => void;
}) {
  if (totalPages <= 1) {
    return null;
  }

  return (
    <div className="mt-4 flex gap-3 text-sm">
      <button type="button" className="disabled:opacity-40" disabled={first} onClick={() => onPage(page - 1)}>
        Previous
      </button>
      <span className="text-[var(--muted)]">
        Page {page + 1} of {totalPages}
      </span>
      <button type="button" className="disabled:opacity-40" disabled={last} onClick={() => onPage(page + 1)}>
        Next
      </button>
    </div>
  );
}
