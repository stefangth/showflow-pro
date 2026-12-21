import * as React from "react";

import { cn } from "@/lib/utils";
import { PINNED } from "./pinned-cell";

/**
 * Whether the scroller's content is wider than the scroller. Feeds `data-overflow` on the
 * Table's wrapper, so a `pinned` first column draws its hairline only while the table scrolls.
 */
function useOverflowX(): [(el: HTMLDivElement | null) => void, boolean] {
  const [el, setEl] = React.useState<HTMLDivElement | null>(null);
  const [overflow, setOverflow] = React.useState(false);
  const ref = React.useCallback((node: HTMLDivElement | null) => {
    setEl(node);
    if (node) setOverflow(node.scrollWidth > node.clientWidth);
  }, []);
  React.useEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setOverflow(el.scrollWidth > el.clientWidth));
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [el]);
  return [ref, overflow];
}

const Table = React.forwardRef<HTMLTableElement, React.HTMLAttributes<HTMLTableElement>>(
  ({ className, ...props }, ref) => {
    const [scroller, overflow] = useOverflowX();
    return (
      <div ref={scroller} data-overflow={overflow ? "true" : "false"} className="group/list relative w-full overflow-auto">
        <table ref={ref} className={cn("w-full caption-bottom text-control", className)} {...props} />
      </div>
    );
  },
);
Table.displayName = "Table";

const TableHeader = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, ...props }, ref) => <thead ref={ref} className={cn("[&_tr]:border-b", className)} {...props} />,
);
TableHeader.displayName = "TableHeader";

const TableBody = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, ...props }, ref) => (
    <tbody ref={ref} className={cn("[&_tr:last-child]:border-0", className)} {...props} />
  ),
);
TableBody.displayName = "TableBody";

const TableFooter = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, ...props }, ref) => (
    <tfoot ref={ref} className={cn("border-t bg-muted/50 font-medium [&>tr]:last:border-b-0", className)} {...props} />
  ),
);
TableFooter.displayName = "TableFooter";

const TableRow = React.forwardRef<HTMLTableRowElement, React.HTMLAttributes<HTMLTableRowElement>>(
  ({ className, ...props }, ref) => (
    <tr
      ref={ref}
      className={cn("group/row h-[34px] border-b transition-colors data-[state=selected]:bg-muted hover:bg-muted/50", className)}
      {...props}
    />
  ),
);
TableRow.displayName = "TableRow";

interface TableHeadProps extends React.ThHTMLAttributes<HTMLTableCellElement> {
  numeric?: boolean;
  /** Stick to the left edge while the table scrolls sideways (the first column of a list). */
  pinned?: boolean;
}


const TableHead = React.forwardRef<HTMLTableCellElement, TableHeadProps>(
  ({ className, numeric, pinned, ...props }, ref) => (
    <th
      ref={ref}
      className={cn(
        "h-[34px] px-4 text-left align-middle text-eyebrow font-semibold uppercase tracking-[1.4px] text-muted-foreground [&:has([role=checkbox])]:pr-0",
        numeric && "text-right",
        pinned && PINNED,
        className,
      )}
      {...props}
    />
  ),
);
TableHead.displayName = "TableHead";

interface TableCellProps extends React.TdHTMLAttributes<HTMLTableCellElement> {
  numeric?: boolean;
  /** Stick to the left edge while the table scrolls sideways (the first column of a list). */
  pinned?: boolean;
}

const TableCell = React.forwardRef<HTMLTableCellElement, TableCellProps>(
  ({ className, numeric, pinned, ...props }, ref) => (
    <td
      ref={ref}
      className={cn(
        "px-4 py-0 text-control align-middle [&:has([role=checkbox])]:pr-0",
        numeric && "text-right tabular-nums",
        pinned && PINNED,
        className,
      )}
      {...props}
    />
  ),
);
TableCell.displayName = "TableCell";

const TableCaption = React.forwardRef<HTMLTableCaptionElement, React.HTMLAttributes<HTMLTableCaptionElement>>(
  ({ className, ...props }, ref) => (
    <caption ref={ref} className={cn("mt-4 text-control text-muted-foreground", className)} {...props} />
  ),
);
TableCaption.displayName = "TableCaption";

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption };
