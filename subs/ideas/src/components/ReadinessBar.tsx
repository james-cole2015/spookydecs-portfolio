// Thin labelled progress bar used by the list (plan readiness / build step progress).
import { Progress } from '@heroui/react';

export function ReadinessBar({
  fraction,
  label,
  ready,
}: {
  fraction: number;
  label: string;
  ready?: boolean;
}) {
  const value = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  return (
    <div className="flex min-w-28 items-center gap-2">
      <Progress
        aria-label={label}
        size="sm"
        value={value}
        color={ready ? 'success' : 'primary'}
        className="flex-1"
      />
      <span className="whitespace-nowrap text-small text-default-500">{label}</span>
    </div>
  );
}
