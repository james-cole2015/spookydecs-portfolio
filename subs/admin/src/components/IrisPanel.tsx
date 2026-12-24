/**
 * Iris command bar (#730 refined) — one slim "Ask Iris about your inventory…" bar with a
 * Cmd/Ctrl+K hint and plain suggestion pills below; the multi-turn transcript opens under
 * it once a conversation starts. Port of components/IrisPanel.js: stateful conversation, multi-turn `POST /iris/chat`, the "thinking" indicator,
 * and 401/error handling — full parity with the vanilla behavior. Frontend-only;
 * the iris_handler Bedrock backend is untouched.
 *
 * On a 401 the API layer (submitIrisQuery) redirects to login and returns null —
 * we leave the transcript as-is while the redirect happens. Any other failure
 * surfaces an assistant-bubble apology, matching the original.
 */
import { useEffect, useRef, useState } from 'react';
import { Button, Input } from '@heroui/react';
import { ChevronDown, MessageCircle } from 'lucide-react';
import { submitIrisQuery } from '../api/adminApi';
import type { IrisMessage } from '../config/adminConfig';

const EXAMPLE_QUERIES = [
  'Which totes hold the Halloween lights?',
  'Pack the skeleton arch into tote 12',
  'What needs repair before October?',
];

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function IrisPanel() {
  const [expanded, setExpanded] = useState(false);
  const [messages, setMessages] = useState<IrisMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll to the latest turn (mirrors the vanilla scrollTop = scrollHeight).
  useEffect(() => {
    if (expanded) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, expanded]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendQuery(input);
  }

  async function sendQuery(raw: string) {
    const query = raw.trim();
    if (!query || loading) return;
    setExpanded(true);

    const userMsg: IrisMessage = { role: 'user', content: query, timestamp: new Date().toISOString() };
    // Include the just-added user turn in the payload (parity with the original).
    const history = [...messages, userMsg];
    setMessages(history);
    setInput('');
    setLoading(true);

    try {
      const payload = history.map((m) => ({ role: m.role, content: m.content }));
      const result = await submitIrisQuery(payload);
      // null === 401 redirect already in flight; leave the transcript untouched.
      if (result) {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: result.response, timestamp: new Date().toISOString() },
        ]);
      }
    } catch (err) {
      console.error('Iris error:', err);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'Sorry, something went wrong. Please try again.',
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  const barRef = useRef<HTMLInputElement | null>(null);
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');

  // Cmd/Ctrl+K focuses the command bar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        barRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div>
      {/* Slim command bar */}
      <form onSubmit={handleSubmit}>
        <Input
          ref={barRef}
          value={input}
          onValueChange={setInput}
          placeholder="Ask Iris about your inventory…"
          aria-label="Ask Iris"
          autoComplete="off"
          isDisabled={loading}
          variant="bordered"
          radius="lg"
          startContent={<MessageCircle size={18} className="flex-none text-default-500" aria-hidden="true" />}
          endContent={
            input.trim() ? (
              <Button type="submit" size="sm" color="primary" variant="flat" isLoading={loading} className="h-7 min-w-0 px-3">
                Send
              </Button>
            ) : (
              <kbd className="hidden rounded-small border border-default-300 px-1.5 py-px font-sans text-[11px] text-default-500 sm:inline">
                {isMac ? '⌘K' : 'Ctrl K'}
              </kbd>
            )
          }
          classNames={{
            inputWrapper: 'h-11 min-h-11 border-1 border-divider bg-content1 shadow-none',
            input: 'text-base sm:text-small',
          }}
        />
      </form>

      {/* Suggestion pills */}
      <div className="mt-2.5 flex flex-wrap gap-2">
        {EXAMPLE_QUERIES.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => void sendQuery(q)}
            className="cursor-pointer rounded-full border border-divider px-2.5 py-[3px] text-tiny text-default-600 transition-colors hover:border-default-300 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Transcript — appears once a conversation starts */}
      {expanded && (
        <div className="mt-3 flex h-96 flex-col rounded-large border border-divider bg-content1">
          <div className="flex items-center justify-between border-b border-divider px-4 py-2">
            <span className="text-small font-semibold text-foreground">Iris</span>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="flex items-center gap-1 text-tiny text-default-500 hover:text-foreground"
            >
              Hide conversation <ChevronDown size={14} aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.length === 0 && (
              <div className="rounded-large bg-content2 px-3 py-2 text-small text-default-500">
                Welcome! Ask me anything about your SpookyDecs inventory.
              </div>
            )}
            {messages.map((msg, i) => (
              <MessageBubble key={i} message={msg} />
            ))}
            {loading && (
              <div className="flex flex-col items-start">
                <div className="rounded-large bg-content2 px-3 py-2 text-small italic text-default-500">
                  Iris is thinking…
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>
      )}
      {!expanded && messages.length > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="mt-2 text-tiny text-primary hover:underline"
        >
          Show conversation
        </button>
      )}
    </div>
  );
}

function MessageBubble({ message }: { message: IrisMessage }) {
  const isUser = message.role === 'user';
  return (
    <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap rounded-large px-3 py-2 text-small ${
          isUser ? 'bg-primary text-primary-foreground' : 'bg-content2 text-foreground'
        }`}
      >
        {message.content}
      </div>
      <span className="mt-1 text-tiny text-default-400">{formatTime(message.timestamp)}</span>
    </div>
  );
}
