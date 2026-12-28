// Igor tab: the human description ("You"), Igor's own description ("Igor", never overwrites
// the human one), and the enrichment panel with the Ask Igor gate.
import { Card, CardBody, CardHeader } from '@heroui/react';
import type { Idea } from '../../config/lifecycle';
import type { AgentEnrichment } from '../../config/ideasConfig';
import { isStaleSaved } from '../../lib/descriptionEval';
import { EnrichmentPanel } from '../EnrichmentPanel';

export function IgorTab({ idea }: { idea: Idea }) {
  const readOnly = idea.status !== 'Idea' && idea.status !== 'Planning';
  return (
    <div className="flex flex-col gap-4">
      <Card shadow="sm">
        <CardHeader>
          <h3 className="text-medium font-semibold text-foreground">You</h3>
        </CardHeader>
        <CardBody className="pt-0">
          <p className={`whitespace-pre-wrap text-small ${idea.description ? 'text-foreground/80' : 'text-default-400'}`}>
            {idea.description || 'No description provided.'}
          </p>
        </CardBody>
      </Card>

      {idea.igor_description && (
        <Card shadow="sm" data-testid="igor-description">
          <CardHeader>
            <h3 className="text-medium font-semibold text-foreground">Igor</h3>
          </CardHeader>
          <CardBody className="pt-0">
            <p className="whitespace-pre-wrap text-small text-foreground/80">{idea.igor_description}</p>
          </CardBody>
        </Card>
      )}

      <EnrichmentPanel
        ideaId={idea.id}
        initial={idea.agent_enrichment as AgentEnrichment | undefined}
        readOnly={readOnly}
        descriptionRobust={idea.description_robust}
        descriptionUnmet={idea.description_unmet}
        descriptionStale={isStaleSaved(idea)}
      />
    </div>
  );
}
