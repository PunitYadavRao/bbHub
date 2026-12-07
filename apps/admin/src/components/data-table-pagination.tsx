"use client";

/**
 * Pagination footer for server-paged tables: "N rows selected", "Page X of Y" and
 * first/previous/next/last buttons. Adapted from DataTablePagination in
 * next-shadcn-dashboard-starter (MIT, Copyright (c) 2023 Kiranism; see THIRD_PARTY_NOTICES.md),
 * rewritten for BBHub's kr-* styles and react-icons, without TanStack Table.
 */
import {
  RiArrowLeftDoubleLine,
  RiArrowLeftSLine,
  RiArrowRightDoubleLine,
  RiArrowRightSLine,
} from "react-icons/ri";

export function DataTablePagination({
  page,
  pageSize,
  total,
  selectedCount,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  /** Omit for tables without row selection. */
  selectedCount?: number;
  onPageChange: (page: number) => void;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const canPrevious = page > 1;
  const canNext = page < pageCount;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
        padding: "10px 16px",
        borderTop: "1px solid var(--admin-border-muted)",
        fontSize: 12,
        color: "var(--admin-text-3)",
      }}
    >
      <div role="status">
        {selectedCount === undefined
          ? `${total.toLocaleString("en-IN")} total`
          : `${selectedCount} ${selectedCount === 1 ? "row" : "rows"} selected.`}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <div role="status" style={{ fontWeight: 600, color: "var(--admin-text-2)" }}>
          Page {page} of {pageCount}
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          <button
            type="button"
            className="kr-btn kr-btn-sm kr-btn-icon"
            aria-label="Go to first page"
            disabled={!canPrevious}
            onClick={() => onPageChange(1)}
          >
            <RiArrowLeftDoubleLine size={14} />
          </button>
          <button
            type="button"
            className="kr-btn kr-btn-sm kr-btn-icon"
            aria-label="Go to previous page"
            disabled={!canPrevious}
            onClick={() => onPageChange(page - 1)}
          >
            <RiArrowLeftSLine size={14} />
          </button>
          <button
            type="button"
            className="kr-btn kr-btn-sm kr-btn-icon"
            aria-label="Go to next page"
            disabled={!canNext}
            onClick={() => onPageChange(page + 1)}
          >
            <RiArrowRightSLine size={14} />
          </button>
          <button
            type="button"
            className="kr-btn kr-btn-sm kr-btn-icon"
            aria-label="Go to last page"
            disabled={!canNext}
            onClick={() => onPageChange(pageCount)}
          >
            <RiArrowRightDoubleLine size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
