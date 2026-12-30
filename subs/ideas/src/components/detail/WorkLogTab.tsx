// Work log tab: read-only. Logging moves to the workbench (D25); existing build_sessions stay visible.
import { Card, CardBody } from '@heroui/react';
import { workLoggedMin, type Idea } from '../../config/lifecycle';
import { formatDate, formatDuration } from '../../lib/format';

export function WorkLogTab({ idea }: { idea: Idea }) {
  const sessions = [...(idea.build_sessions ?? [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const total = workLoggedMin(idea);
  const steps = idea.build_instructions ?? [];

  return (
    <Card shadow="sm">
      <CardBody className="gap-3">
        {sessions.length === 0 ? (
          <p className="text-small text-default-400">No work logged yet.</p>
        ) : (
          <>
            <p className="text-small font-medium text-foreground" data-testid="worklog-summary">
              {sessions.length} session{sessions.length === 1 ? '' : 's'}
              {total > 0 ? ` - ${formatDuration(total)}` : ''}
            </p>
            <div className="flex flex-col divide-y divide-default-100" data-testid="worklog-list">
              {sessions.map((s) => {
                const linked = steps.find((st) => st.step_id && st.step_id === s.step_ref);
                return (
                  <div key={s.session_id} className="flex flex-col gap-0.5 py-2">
                    <div className="flex gap-3 text-small">
                      <span className="font-medium text-foreground">{formatDate(s.date)}</span>
                      {s.duration_min ? <span className="text-default-400">{formatDuration(s.duration_min)}</span> : null}
                    </div>
                    {s.notes && <p className="text-small text-default-500">{s.notes}</p>}
                    {linked && (
                      <p className="text-tiny text-default-400">Step: {linked.title || `Step ${linked.step}`}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
