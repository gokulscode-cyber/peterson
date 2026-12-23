import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export default function ScrollableTable({ children }) {
  const viewport = useRef(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useLayoutEffect(() => {
    const table = viewport.current.querySelector("table");
    const headers = table.tHead?.rows[0]?.cells;
    if (!headers) return;
    for (const row of table.tBodies[0].rows) {
      for (const cell of row.cells) {
        cell.dataset.label = headers[cell.cellIndex]?.textContent || "";
      }
    }
  }, [children]);

  const update = useCallback(() => {
    const element = viewport.current;
    // Check the full width so the arrow gutters never cause overflow on their own.
    const overflow = element.scrollWidth > element.parentElement.clientWidth + 1;
    const start = Math.max(0, element.scrollLeft);
    const end = Math.max(0, element.scrollWidth - element.clientWidth - start);
    // Round the visible header, including when scrolled between columns.
    element.style.setProperty("--header-start", start + "px");
    element.style.setProperty("--header-end", end + "px");
    const left = overflow && start > 1;
    const right = overflow && end > 1;
    setEdges(old => old.left === left && old.right === right ? old : { left, right });
  }, []);

  useLayoutEffect(() => {
    const element = viewport.current;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    observer.observe(element.querySelector("table"));
    element.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", update);
    };
  }, [update]);

  function scroll(direction) {
    const element = viewport.current;
    element.scrollBy({
      left: direction * Math.round(element.clientWidth * 0.8),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
    });
    update();
  }

  return <div className={edges.left || edges.right ? "scrollable-table has-arrows" : "scrollable-table"}>
    <div className="table-wrap" ref={viewport}>{children}</div>
    {edges.left && <button type="button" className="table-arrow table-left" aria-label="Scroll table left" onClick={() => scroll(-1)}>
      <ChevronLeft size={20} aria-hidden="true"/>
    </button>}
    {edges.right && <button type="button" className="table-arrow table-right" aria-label="Scroll table right" onClick={() => scroll(1)}>
      <ChevronRight size={20} aria-hidden="true"/>
    </button>}
  </div>;
}
