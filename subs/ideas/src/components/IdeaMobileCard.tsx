// Phone list card on the StorageCard pattern; the season tile is token-based (no hex).
import { Card, CardBody, Chip } from '@heroui/react';
import { Ghost, Snowflake, Sparkles } from 'lucide-react';
import { SeasonChip, StatusChip, Typography } from '@spookydecs/ui';
import { STAGE_COLOR, pendingCount, type Idea } from '../config/lifecycle';
import { ideaStage, targetLabel } from '../lib/listFilters';
import { loggedLabel, rowProgress } from './ideaRowMeta';
import { ReadinessBar } from './ReadinessBar';

function SeasonTile({ season }: { season: string }) {
  const s = (season || '').toLowerCase();
  const Icon = s === 'halloween' ? Ghost : s === 'christmas' ? Snowflake : Sparkles;
  const tone = s === 'halloween' ? 'bg-warning/15 text-warning' : s === 'christmas' ? 'bg-success/15 text-success' : 'bg-secondary/15 text-secondary';
  return (
    <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-large ${tone}`} aria-hidden="true">
      <Icon size={24} />
    </div>
  );
}

export function IdeaMobileCard({ idea, onOpen }: { idea: Idea; onOpen: (id: string) => void }) {
  const stage = ideaStage(idea);
  const progress = rowProgress(idea);
  const drafts = pendingCount(idea);
  return (
    <Card shadow="md" isPressable onPress={() => onOpen(idea.id)} className="w-full bg-content1" data-testid="idea-card">
      <CardBody className="gap-3">
        <div className="flex items-start gap-3">
          <SeasonTile season={idea.season} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Typography type="h6" as="div" className="truncate text-foreground">
                {idea.title}
              </Typography>
              {drafts > 0 && <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-secondary" aria-label="Igor drafts waiting" />}
            </div>
            <Typography type="body-xs" as="div" className="truncate font-mono text-default-500">
              {idea.id}
            </Typography>
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          <SeasonChip value={idea.season} />
          <StatusChip value={stage ?? String(idea.status)} colorMap={STAGE_COLOR} />
          {stage === 'Building' && idea.ready_to_complete && (
            <Chip size="sm" variant="flat" color="success">Ready to complete</Chip>
          )}
          {idea.stale && (
            <Chip size="sm" variant="flat" color="default">Stale</Chip>
          )}
        </div>
        {progress && <ReadinessBar fraction={progress.fraction} label={progress.label} ready={progress.ready} />}
        <div className="flex justify-between text-small text-default-500">
          <span>{targetLabel(idea.target_year)}</span>
          <span>{loggedLabel(idea)} logged</span>
        </div>
      </CardBody>
    </Card>
  );
}
