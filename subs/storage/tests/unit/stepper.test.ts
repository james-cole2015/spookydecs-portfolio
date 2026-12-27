import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Stepper } from '../../../../packages/ui/src/components/Stepper';

const steps = ['Type', 'Details', 'Review'];
const render = (props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(Stepper, { steps, current: 2, ...props }));

describe('Stepper (#765, UC9)', () => {
  it('defaults keep the original list class, no caption, labels always visible', () => {
    const html = render();
    expect(html).toContain('<ol class="mb-6 flex flex-wrap items-center gap-2" aria-label="Progress">');
    expect(html).not.toContain('Step 2 of 3');
    expect(html).not.toContain('hidden sm:inline');
  });
  it('showCount renders the caption', () => {
    expect(render({ showCount: true })).toContain('Step 2 of 3');
  });
  it('compact hides only non-current labels below sm', () => {
    const html = render({ compact: true });
    expect(html.match(/hidden sm:inline/g)).toHaveLength(2);
    expect(html).toContain('text-foreground">Details');
  });
  it('className replaces mb-6', () => {
    const html = render({ className: 'mb-3' });
    expect(html).toContain('class="mb-3 flex');
    expect(html).not.toContain('mb-6');
  });
});
