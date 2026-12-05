import { useEffect, useRef, useState } from 'react';
import { Loader2, Send, Trash2 } from 'lucide-react';
import type { TelegramMirrorMessage } from '../types/game';

interface MinaTelegramChatTabProps {
  connected: boolean;
  messages: TelegramMirrorMessage[];
  unreadCount: number;
  error?: string;
  onSendMessage?: (text: string) => Promise<void>;
  onClearMessages?: () => Promise<void>;
  onMarkRead?: () => Promise<void>;
}

function formatTelegramTime(createdAt?: number): string {
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return '';
  return new Date(createdAt).toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function MinaTelegramChatTab({
  connected,
  messages,
  unreadCount,
  error = '',
  onSendMessage,
  onClearMessages,
  onMarkRead,
}: MinaTelegramChatTabProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [localError, setLocalError] = useState('');
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    if (connected && unreadCount > 0 && onMarkRead) {
      void onMarkRead();
    }
  }, [connected, unreadCount, onMarkRead]);

  useEffect(() => {
    if (connected) {
      textareaRef.current?.focus();
    }
  }, [connected]);

  const sendText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending || !onSendMessage) return;
    setSending(true);
    setLocalError('');
    try {
      await onSendMessage(trimmed);
      setInput('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'ส่งข้อความไป Telegram ไม่สำเร็จ');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    void sendText(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleClear = async () => {
    if (!onClearMessages || clearing || sending) return;
    setClearing(true);
    setLocalError('');
    try {
      await onClearMessages();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'ล้างสำเนาแชท Telegram ในเว็บไม่สำเร็จ');
    } finally {
      setClearing(false);
    }
  };

  if (!connected) {
    return (
      <div className="cozy-scroll flex-1 overflow-y-auto p-5">
        <div className="rounded-xl border border-[#E2D9CC] bg-[#F4EDE3] p-5 text-center">
          <p className="text-sm font-semibold text-[#29221D]">
            ยังไม่ได้เชื่อมต่อ Telegram
          </p>
          <p className="mt-2 text-xs leading-relaxed text-[#6E6258]">
            เชื่อมต่อ Telegram ในหน้าตั้งค่า (Settings) เพื่อรับ–ส่งข้อความ 2 ทางผ่านมีน่า รวมถึงใช้ฟีเจอร์พยากรณ์อากาศ (<code className="rounded bg-[#E9DFD1] px-1 py-0.5 text-[#52473E]">/weather</code>) และข่าวสาร (<code className="rounded bg-[#E9DFD1] px-1 py-0.5 text-[#52473E]">/news</code>) ใน Telegram ครับ
          </p>
        </div>
      </div>
    );
  }

  const combinedError = localError || error;

  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E8DFD3] bg-[#F8F3EC] px-5 py-2.5">
        <p className="text-[11px] leading-snug text-[#6E6258]">
          แชท 2 ทางกับ Telegram · พยากรณ์อากาศ (<span className="font-medium text-[#29221D]">/weather</span>) และข่าวสาร (<span className="font-medium text-[#29221D]">/news</span>) ใช้งานใน Telegram
        </p>
        {onClearMessages && messages.length > 0 && (
          <button
            type="button"
            onClick={() => void handleClear()}
            disabled={clearing || sending}
            title="ล้างเฉพาะสำเนาในหน้าเว็บ ไม่ลบประวัติในแอป Telegram"
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[11px] font-medium text-[#7A6D62] transition-colors hover:text-[#B5472A] disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{clearing ? 'กำลังล้าง...' : 'ล้างสำเนา'}</span>
          </button>
        )}
      </div>

      <div className="cozy-scroll flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {messages.length === 0 ? (
          <div className="space-y-3 py-4">
            <div className="rounded-xl border border-[#E2D9CC] bg-[#F4EDE3] p-4">
              <p className="text-sm font-semibold text-[#29221D]">
                พร้อมรับ–ส่งข้อความกับ Telegram แล้วครับ
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5C5046]">
                พิมพ์ข้อความด้านล่างเพื่อส่งตรงไปยังห้องแชท Telegram ของคุณ ข้อความตอบกลับและแจ้งเตือนจาก Telegram จะซิงก์เข้ามาที่นี่อัตโนมัติ
              </p>
            </div>
            {onSendMessage && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void sendText('/cmd')}
                  className="cursor-pointer rounded-lg border border-[#D8CCBC] bg-white px-3 py-1.5 text-xs font-medium text-[#3D342D] transition-colors hover:border-[#D97736] hover:bg-[#FFFDF9] disabled:opacity-50"
                >
                  ส่ง /cmd ดูเมนูคำสั่งใน Telegram
                </button>
              </div>
            )}
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.direction === 'incoming' && msg.kind !== 'notification';
            const isNotification = msg.kind === 'notification';
            const timeLabel = formatTelegramTime(msg.createdAt);

            return (
              <div
                key={`tg-${msg.id}`}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-1 flex items-center gap-1.5 text-xs text-[#7D7065]">
                  <span className="font-medium text-[#4A3F37]">
                    {isUser ? 'คุณ' : 'Telegram'}
                  </span>
                  {isNotification && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#B45309]">แจ้งเตือน</span>
                    </>
                  )}
                  {timeLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{timeLabel}</span>
                    </>
                  )}
                </div>
                <div
                  className={`max-w-[92%] rounded-xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                    isUser
                      ? 'bg-[#29221D] text-[#FAF6F0]'
                      : isNotification
                        ? 'border border-[#E6C9A8] bg-[#FFF8F0] text-[#29221D]'
                        : 'border border-[#E2D9CC] bg-white text-[#29221D]'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}

        {combinedError && (
          <div
            role="alert"
            className="rounded-xl border border-[#DFB4A8] bg-[#FDF2EF] px-4 py-3 text-xs text-[#8C2F1B]"
          >
            {combinedError}
          </div>
        )}

        <div ref={listEndRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-[#E2D9CC] bg-[#F4EDE3] p-4"
      >
        <div className="flex items-end gap-2 rounded-xl border border-[#D6C9B8] bg-white p-2 focus-within:border-[#D97736]">
          <textarea
            ref={textareaRef}
            rows={2}
            maxLength={1200}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="พิมพ์ข้อความส่งไปยัง Telegram..."
            disabled={sending || !onSendMessage}
            className="cozy-scroll max-h-32 min-h-[44px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm leading-relaxed text-[#29221D] placeholder:text-[#96897D] focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!input.trim() || sending || !onSendMessage}
            aria-label="ส่งข้อความไป Telegram"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#D97736] text-[#FAF6F0] transition-colors duration-150 hover:bg-[#C6682A] disabled:cursor-not-allowed disabled:bg-[#CFC4B6] disabled:text-[#FAF6F0]"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </div>
        <p className="mt-2 text-xs text-[#7D7065]">
          กด Enter เพื่อส่งไป Telegram · Shift+Enter ขึ้นบรรทัดใหม่
        </p>
      </form>
    </>
  );
}
