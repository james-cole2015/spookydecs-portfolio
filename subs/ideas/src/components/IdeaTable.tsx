// Desktop list: HeroUI Table (design.md section 2). Row press opens the idea.
import { Chip, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow, Tooltip } from '@heroui/react';
import { SeasonChip, StatusChip } from '@spookydecs/ui';
import { STAGE_COLOR, pendingCount, type Idea } from '../config/lifecycle';
import { ideaStage, targetLabel } from '../lib/listFilters';
import { loggedLabel, rowProgress } from './ideaRowMeta';
import { ReadinessBar } from './ReadinessBar';

export function IdeaTable({ ideas, onOpen }: { ideas: Idea[]; onOpen: (id: string) => void }) {
  return (
    <Table
      aria-label="Ideas"
      removeWrapper
      className="rounded-large border border-divider bg-content1 p-1"
      classNames={{ td: 'py-3' }}
      onRowAction={(key) => onOpen(String(key))}
    >
      <TableHeader>
        <TableColumn>IDEA</TableColumn>
        <TableColumn>SEASON</TableColumn>
        <TableColumn>STAGE</TableColumn>
        <TableColumn>TARGET</TableColumn>
        <TableColumn>READINESS</TableColumn>
        <TableColumn>LOGGED</TableColumn>
      </TableHeader>
      <TableBody>
        {ideas.map((idea) => {
          const stage = ideaStage(idea);
          const progress = rowProgress(idea);
          const drafts = pendingCount(idea);
          return (
            <TableRow key={idea.id} className="cursor-pointer" data-testid="idea-row">
              <TableCell>
                <div className="flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-medium font-semibold text-foreground">{idea.title}</span>
                    {drafts > 0 && (
                      <Tooltip content={`${drafts} Igor draft${drafts === 1 ? '' : 's'} waiting`}>
                        <span
                          data-testid="igor-dot"
                          aria-label={`${drafts} Igor drafts waiting`}
                          className="inline-block h-2 w-2 rounded-full bg-secondary"
                        />
                      </Tooltip>
                    )}
                    {stage === 'Building' && idea.ready_to_complete && (
                      <Chip size="sm" variant="flat" color="success" data-testid="ready-chip">
                        Ready to complete
                      </Chip>
                    )}
                    {idea.stale && (
                      <Chip size="sm" variant="flat" color="default" data-testid="stale-chip">
                        Stale
                      </Chip>
                    )}
                  </div>
                  <span className="font-mono text-small text-default-500">{idea.id}</span>
                </div>
              </TableCell>
              <TableCell>
                <SeasonChip value={idea.season} />
              </TableCell>
              <TableCell>
                <StatusChip value={stage ?? String(idea.status)} colorMap={STAGE_COLOR} />
              </TableCell>
              <TableCell>{targetLabel(idea.target_year)}</TableCell>
              <TableCell>
                {progress ? (
                  <ReadinessBar fraction={progress.fraction} label={progress.label} ready={progress.ready} />
                ) : (
                  <span className="text-default-400">—</span>
                )}
              </TableCell>
              <TableCell>{loggedLabel(idea)}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
