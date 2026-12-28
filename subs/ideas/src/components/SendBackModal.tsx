// SendBackModal (UC5b, #770): confirm sending a Building idea back to Planning, or carrying a plan
// over to the next season. It never calls the API: the caller (#929 send back, #928 carry-over)
// performs the write and passes `isLoading` / `error` back. The year is client-supplied; the server
// only validates it (H-4). Year options come from `targetYearOptions` (H-2).
import { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Select,
  SelectItem,
  Textarea,
} from '@heroui/react';
import { reasonText, targetYearOptions } from '../config/lifecycle';

export interface SendBackError {
  message: string;
  reasons?: Array<{ code: string; message?: string; [k: string]: unknown }>;
}

export interface SendBackModalProps {
  title: string;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (value: { reason?: string; targetYear?: number }) => void;
  /** Preselected year (e.g. `carryOverYear(idea)`); used when >= the current UTC year. */
  defaultTargetYear?: number;
  isLoading?: boolean;
  error?: SendBackError | null;
  variant?: 'sendBack' | 'carryOver';
  heading?: string;
  confirmLabel?: string;
  helper?: string;
}

const VARIANT_COPY = {
  sendBack: {
    heading: 'Send back to Planning',
    confirmLabel: 'Send back',
    helper: 'Moves the build back to Planning. Your steps and logged work are kept.',
  },
  carryOver: {
    heading: 'Carry over',
    confirmLabel: 'Carry over to next year',
    helper: "Keeps the plan and moves it to the next season's list.",
  },
} as const;

export function SendBackModal({
  title,
  isOpen,
  onClose,
  onConfirm,
  defaultTargetYear,
  isLoading = false,
  error,
  variant = 'sendBack',
  heading,
  confirmLabel,
  helper,
}: SendBackModalProps) {
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const initialYear =
    typeof defaultTargetYear === 'number' && defaultTargetYear >= currentYear ? defaultTargetYear : currentYear;
  const options = useMemo(
    () => targetYearOptions(now, [initialYear]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialYear, currentYear],
  );
  const [year, setYear] = useState<number>(initialYear);
  const [reason, setReason] = useState('');

  // Reset each time the modal opens so a stale choice never leaks between ideas.
  useEffect(() => {
    if (isOpen) {
      setYear(initialYear);
      setReason('');
    }
  }, [isOpen, initialYear]);

  const copy = VARIANT_COPY[variant];
  const reasons = error?.reasons ?? [];

  function handleClose() {
    if (!isLoading) onClose();
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      isDismissable={!isLoading}
      hideCloseButton={isLoading}
      isKeyboardDismissDisabled={isLoading}
      size="md"
      placement="bottom"
      scrollBehavior="inside"
    >
      <ModalContent>
        <ModalHeader className="flex flex-col gap-0.5">
          <span>{heading ?? copy.heading}</span>
          <span className="text-small font-normal text-default-500">{title}</span>
        </ModalHeader>
        <ModalBody className="gap-4">
          <p className="text-small text-default-500">{helper ?? copy.helper}</p>
          <Select
            label="Target year"
            selectedKeys={[String(year)]}
            disallowEmptySelection
            isDisabled={isLoading}
            onChange={(e) => e.target.value && setYear(Number(e.target.value))}
          >
            {options.map((y) => (
              <SelectItem key={String(y)}>{String(y)}</SelectItem>
            ))}
          </Select>
          <Textarea
            label="Reason (optional)"
            minRows={2}
            value={reason}
            onValueChange={setReason}
            isDisabled={isLoading}
            classNames={{ input: 'text-base' }}
          />
          {error && (
            <div role="alert" className="flex flex-col gap-1 text-small text-danger">
              {reasons.length > 0 ? (
                reasons.map((r, i) => <p key={`${r.code}-${i}`}>{reasonText(r)}</p>)
              ) : (
                <p>{error.message}</p>
              )}
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <Button variant="light" onPress={handleClose} isDisabled={isLoading}>
            Cancel
          </Button>
          <Button
            color="warning"
            isLoading={isLoading}
            onPress={() => onConfirm({ reason: reason.trim() || undefined, targetYear: year })}
          >
            {confirmLabel ?? copy.confirmLabel}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
