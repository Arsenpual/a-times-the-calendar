import type { User } from 'firebase/auth';
import { ExternalLink, Inbox, Mail, ShieldCheck, Star, X } from 'lucide-react';

export interface MailboxModalProps {
  googleUser: User | null;
  accessToken: string | null;
  isSigningIn: boolean;
  authError: string | null;
  gmailScopeMissing: boolean;
  unreadCount: number;
  locallyReadIds: ReadonlySet<string>;
  onMarkMessageRead: (messageId: string, wasUnread: boolean) => void;
  onMarkAllRead: (messageIds: string[]) => void;
  onSyncUnreadStatus: () => void;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onTokenExpired: () => void;
  onGmailScopeError: () => void;
  onClose: () => void;
}

export function MailboxModal({ googleUser, onClose }: MailboxModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ตู้ไปรษณีย์ริมถนน Gmail"
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0C0A09]/80 p-3 backdrop-blur-xs sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex w-full max-w-xl flex-col overflow-hidden rounded-2xl border-4 border-[#2B4B5F] bg-[#FAF6F0] text-[#29221D] shadow-2xl"
      >
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#D8C5AE] bg-[#EFE5D7] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#2D4F63] text-[#FAF6F0]">
              <Mail className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display truncate text-base font-bold text-[#29221D]">
                ตู้ไปรษณีย์ริมถนน · Gmail
              </h2>
              <p className="truncate text-xs text-[#6E6258]">
                {googleUser?.email
                  ? `บัญชีที่เชื่อมต่อ Cozy Desk: ${googleUser.email}`
                  : 'ทางลัดเปิดกล่องจดหมาย Gmail โดยตรง'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D4C5B3] bg-[#FAF6F0] px-3 text-xs font-semibold text-[#3D342D] transition-colors hover:bg-[#E7DCCE]"
          >
            <X className="h-3.5 w-3.5" />
            <span>ปิดตู้ไปรษณีย์</span>
          </button>
        </header>

        <div className="space-y-5 p-6 sm:p-8">
          <div className="rounded-xl border border-[#D8CBB8] bg-white p-5 shadow-xs">
            <div className="flex items-start gap-3.5">
              <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF1F5] text-[#2D4F63]">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div className="space-y-1.5">
                <h3 className="font-display text-base font-bold text-[#29221D]">
                  เปิดอ่านอีเมลบนเว็บ Gmail โดยตรง (ไม่ขอสิทธิ์อ่านอีเมลในแอป)
                </h3>
                <p className="text-xs leading-relaxed text-[#6E6258]">
                  เพื่อปกป้องความเป็นส่วนตัวสูงสุดตามมาตรฐาน Google API Services User Data Policy แอป{' '}
                  <strong>T.i.M.E.S.</strong> ไม่ขอสิทธิ์อ่านข้อความ Gmail (<code>gmail.readonly</code>)
                  และไม่ดึงเนื้อหาอีเมลของคุณเข้ามาในระบบ คุณสามารถกดปุ่มด้านล่างเพื่อเปิดกล่องจดหมายบนเว็บทางการของ Gmail ได้ทันที
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <a
              href="https://mail.google.com/mail/u/0/#inbox"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#2D4F63] px-4 text-xs font-semibold text-[#FAF6F0] shadow-xs transition-colors hover:bg-[#223D4D]"
            >
              <Inbox className="h-4 w-4 shrink-0" />
              <span>เปิดกล่องจดหมาย (Inbox)</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-85" />
            </a>

            <a
              href="https://mail.google.com/mail/u/0/#starred"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#D4C5B3] bg-white px-4 text-xs font-semibold text-[#3D342D] shadow-xs transition-colors hover:bg-[#F3ECE2]"
            >
              <Star className="h-4 w-4 shrink-0 text-[#D99B26]" />
              <span>เปิดอีเมลติดดาว (Starred)</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#6E6258]" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
