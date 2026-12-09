"use client";

import Link from "next/link";
import clsx from "clsx";
import { plotHref } from "@/lib/plot-links";

/**
 * A sub-plot name that opens its detail page. Works in server and client components.
 * Clicks don't bubble, so it is safe inside clickable cards / rows.
 */
export function PlotLink({
  id,
  name,
  className,
  children,
}: {
  id: string | null | undefined;
  name: string;
  className?: string;
  children?: React.ReactNode;
}) {
  if (!id) return <span className={className}>{children ?? name}</span>;
  return (
    <Link
      href={plotHref(id)}
      prefetch={false}
      onClick={(e) => e.stopPropagation()}
      title={`ดูรายละเอียดแปลง ${name}`}
      className={clsx(
        "underline decoration-emerald-300 decoration-dotted underline-offset-[3px] hover:text-emerald-700 hover:decoration-emerald-600",
        className,
      )}
    >
      {children ?? name}
    </Link>
  );
}
