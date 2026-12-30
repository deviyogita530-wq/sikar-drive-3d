import { memo, useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import { MAX_CHAT_LENGTH } from '../sim/multiplayerProtocol';
import type { ChatMessage } from '../types';

interface ChatOverlayProps {
  open: boolean;
  onToggleOpen: () => void;
  messages: ChatMessage[];
  unreadCount: number;
  connected: boolean;
  errorText: string | null;
  onSend: (text: string) => void;
  onInputFocusChange: (focused: boolean) => void;
}

export const ChatOverlay = memo(function ChatOverlay({
  open,
  onToggleOpen,
  messages,
  unreadCount,
  connected,
  errorText,
  onSend,
  onInputFocusChange,
}: ChatOverlayProps) {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [open, messages.length]);

  useEffect(() => {
    if (!open) {
      onInputFocusChange(false);
    }
  }, [open, onInputFocusChange]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setDraft('');
    inputRef.current?.focus();
  };

  if (!open) {
    const recent = messages.slice(-2);
    return (
      <div className="flex flex-col items-end gap-1 pointer-events-none">
        {recent.length > 0 && (
          <div className="hidden md:flex flex-col items-end gap-1 max-w-[230px]">
            {recent.map((m) => (
              <div
                key={m.id}
                className="hud-glass-subtle rounded-lg px-2 py-0.5 text-[10px] leading-snug text-white/90 truncate max-w-full"
              >
                {m.kind === 'system' ? (
                  <span className="text-white/60 italic">{m.text}</span>
                ) : (
                  <>
                    <span className="font-bold mr-1" style={{ color: m.senderColor }}>
                      {m.senderName}:
                    </span>
                    {m.text}
                  </>
                )}
              </div>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Open Chat"
          className="hud-glass hud-btn pointer-events-auto relative px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 text-white/90 hover:text-white cursor-pointer"
        >
          <MessageSquare className="w-3.5 h-3.5 text-amber-300" />
          <span className="hidden sm:inline">Chat</span>
          {unreadCount > 0 && (
            <span className="min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-slate-950 text-[9px] font-bold flex items-center justify-center">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </div>
    );
  }

  return (
    <div
      className="hud-glass rounded-2xl w-[86vw] max-w-[280px] max-h-[44vh] flex flex-col overflow-hidden text-xs text-white pointer-events-auto"
      role="dialog"
      aria-label="In-Game Text Chat"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10">
        <div className="flex items-center gap-1.5">
          <MessageSquare className="w-3.5 h-3.5 text-amber-300" />
          <span className="font-display font-bold text-[12px]">Room Chat</span>
          <span className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-rose-400'}`} />
        </div>
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Close Chat"
          className="w-6 h-6 rounded-md bg-white/8 hover:bg-white/15 flex items-center justify-center cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div
        ref={listRef}
        className="flex-1 overflow-y-auto px-2.5 py-2 flex flex-col gap-1.5 min-h-[110px]"
      >
        {messages.length === 0 ? (
          <p className="text-[11px] text-white/45 text-center my-auto">
            Say hello to other Sikar drivers.
          </p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="text-[11px] leading-snug break-words">
              {m.kind === 'system' ? (
                <span className="text-white/55 italic">{m.text}</span>
              ) : (
                <>
                  <span className="font-bold mr-1" style={{ color: m.senderColor }}>
                    {m.senderName}:
                  </span>
                  <span className="text-white/90">{m.text}</span>
                </>
              )}
            </div>
          ))
        )}
      </div>

      {errorText && (
        <div className="px-2.5 py-1 text-[10px] text-rose-300 bg-rose-500/15 border-t border-rose-400/20">
          {errorText}
        </div>
      )}

      <form onSubmit={handleSubmit} className="p-2 border-t border-white/10 flex gap-1.5">
        <input
          ref={inputRef}
          type="text"
          maxLength={MAX_CHAT_LENGTH}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={() => onInputFocusChange(true)}
          onBlur={() => onInputFocusChange(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              inputRef.current?.blur();
              onToggleOpen();
            }
          }}
          placeholder={connected ? 'Message room...' : 'Connecting...'}
          disabled={!connected}
          aria-label="Chat message input"
          className="flex-1 bg-black/45 border border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-amber-400 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!connected || !draft.trim()}
          aria-label="Send chat message"
          className="hud-btn w-8 h-8 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-white/10 disabled:text-white/35 text-slate-950 flex items-center justify-center shrink-0 cursor-pointer disabled:cursor-not-allowed"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
});
