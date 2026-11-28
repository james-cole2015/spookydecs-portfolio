import { Sparkles } from 'lucide-react';

/** Sparkle mark in a rounded square + wordmark (placeholder brand, #738). */
export function Wordmark({ onPanel = false }: { onPanel?: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 text-lg font-semibold ${onPanel ? 'text-white' : 'text-foreground'}`}>
      <span
        className={`grid h-8 w-8 place-items-center rounded-lg ${
          onPanel ? 'bg-white text-primary-900' : 'bg-primary text-primary-foreground'
        }`}
      >
        <Sparkles size={18} aria-hidden="true" />
      </span>
      SpookyDecs
    </div>
  );
}
