// Inline add row at the foot of a list: Enter adds and keeps focus for the next (#926, UC5.1).
import { useRef, useState } from 'react';
import { Button, Input } from '@heroui/react';
import { ClipboardPaste, Plus } from 'lucide-react';

interface Props {
  label: string;
  placeholder: string;
  onAdd: (text: string) => void;
  onPaste: () => void;
  testId: string;
}

export default function QuickAddRow({ label, placeholder, onAdd, onPaste, testId }: Props) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const commit = () => {
    const t = text.trim();
    if (!t) return;
    onAdd(t);
    setText('');
    ref.current?.focus();
  };
  return (
    <div className="mt-3 flex items-end gap-2">
      <Input
        ref={ref}
        aria-label={label}
        placeholder={placeholder}
        data-testid={testId}
        value={text}
        onValueChange={setText}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
      />
      <Button isIconOnly aria-label={`Add ${label}`} className="h-11 min-w-11" variant="flat" onPress={commit}>
        <Plus size={16} />
      </Button>
      <Button className="h-11" variant="light" startContent={<ClipboardPaste size={16} />} onPress={onPaste}>
        Paste a list
      </Button>
    </div>
  );
}
