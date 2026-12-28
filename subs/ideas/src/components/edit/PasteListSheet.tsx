// Paste-a-list bottom sheet (#926): HeroUI Modal, placement="bottom" (mobile pattern, 44px targets).
import { useMemo, useState } from 'react';
import { Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Textarea } from '@heroui/react';
import { parseMaterialList, parseStepList, type PastedMaterial, type PastedStep } from '../../lib/pasteList';

type Props =
  | { kind: 'steps'; isOpen: boolean; onClose: () => void; existingStepIds: string[]; onApply: (rows: PastedStep[]) => void }
  | { kind: 'materials'; isOpen: boolean; onClose: () => void; onApply: (rows: PastedMaterial[]) => void };

export default function PasteListSheet(props: Props) {
  const [text, setText] = useState('');
  const isSteps = props.kind === 'steps';
  const result = useMemo(() => {
    if (!text.trim()) return { rows: [] as unknown[], warnings: [] as string[] };
    return props.kind === 'steps' ? parseStepList(text, props.existingStepIds) : parseMaterialList(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, props.kind, props.kind === 'steps' ? props.existingStepIds.join(',') : '']);

  const close = () => {
    setText('');
    props.onClose();
  };
  const apply = () => {
    if (!result.rows.length) return;
    if (props.kind === 'steps') props.onApply(result.rows as PastedStep[]);
    else props.onApply(result.rows as PastedMaterial[]);
    close();
  };

  return (
    <Modal isOpen={props.isOpen} onClose={close} placement="bottom" size="2xl" scrollBehavior="inside">
      <ModalContent>
        <ModalHeader>{isSteps ? 'Paste steps' : 'Paste materials'}</ModalHeader>
        <ModalBody>
          <p className="text-small text-default-500">
            {isSteps
              ? 'One step per line. Optional: 45m, outdoor, cure 4h, after 3, low/medium/high, separated by · or |.'
              : 'One material per line. Optional: · have or · to buy.'}
          </p>
          <Textarea
            aria-label="Pasted list"
            data-testid="paste-text"
            minRows={6}
            value={text}
            onValueChange={setText}
            placeholder={isSteps ? 'Prime two coats Kilz · 45m · outdoor · cure 4h · after 3' : 'Kilz primer · to buy'}
          />
          {result.warnings.length > 0 && (
            <ul className="list-disc pl-5 text-small text-warning" data-testid="paste-warnings">
              {result.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          {result.rows.length > 0 && <p className="text-small text-default-500">{result.rows.length} row(s) will be added.</p>}
        </ModalBody>
        <ModalFooter>
          <Button variant="light" className="h-11" onPress={close}>
            Cancel
          </Button>
          <Button color="primary" className="h-11" isDisabled={!result.rows.length} onPress={apply} data-testid="paste-apply">
            Add rows
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
