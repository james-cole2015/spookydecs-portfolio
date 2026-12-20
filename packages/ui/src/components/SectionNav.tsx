import { useEffect, useState } from 'react';

export interface SectionNavItem {
  /** DOM id of the target section (e.g. a SectionCard `id`). */
  id: string;
  label: string;
}

/** Sticky in-page section nav; highlights the section currently in view. */
export function SectionNav({ items, offset = 0 }: { items: SectionNavItem[]; offset?: number }) {
  const [active, setActive] = useState(items[0]?.id ?? '');

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id);
      },
      { rootMargin: `-${offset + 8}px 0px -60% 0px` },
    );
    items.forEach((i) => {
      const el = document.getElementById(i.id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, [items, offset]);

  return (
    <nav
      aria-label="Sections"
      style={{ top: offset }}
      className="sticky z-10 -mx-1 flex gap-1 overflow-x-auto border-b border-divider bg-background/90 px-1 py-2 backdrop-blur"
    >
      {items.map((i) => (
        <a
          key={i.id}
          href={`#${i.id}`}
          aria-current={active === i.id ? 'true' : undefined}
          className={`whitespace-nowrap rounded-medium px-3 py-1 text-small ${
            active === i.id ? 'bg-primary/15 font-medium text-primary' : 'text-default-500 hover:text-foreground'
          }`}
        >
          {i.label}
        </a>
      ))}
    </nav>
  );
}
