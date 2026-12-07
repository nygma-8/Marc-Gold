import { useEffect, useState } from 'react';
import { Mail, X } from 'lucide-react';
import type { User } from 'firebase/auth';

export interface EmailDraft {
  to: string;
  subject: string;
  body: string;
  contextLabel: string;
}

interface GmailDeliveryModalProps {
  draft: EmailDraft | null;
  gmailUser: User | null;
  hasToken: boolean;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onConfirmSend: (finalDraft: EmailDraft) => Promise<{ ok: boolean; detail: string }>;
  onClose: () => void;
}

export function GmailDeliveryModal({
  draft,
  gmailUser,
  hasToken,
  onGoogleSignIn,
  onSignOut,
  onConfirmSend,
  onClose,
}: GmailDeliveryModalProps) {
  const [to, setTo] = useState(draft?.to ?? 'mutuatechplug@gmail.com');
  const [subject, setSubject] = useState(draft?.subject ?? '');
  const [body, setBody] = useState(draft?.body ?? '');
  const [signingIn, setSigningIn] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (draft) {
      setTo(draft.to);
      setSubject(draft.subject);
      setBody(draft.body);
      setFeedback(null);
    }
  }, [draft]);

  useEffect(() => {
    if (!draft) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [draft, onClose]);

  if (!draft) return null;

  const handleSignIn = async () => {
    setSigningIn(true);
    setFeedback(null);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Google Sign-In failed.',
      });
    } finally {
      setSigningIn(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasToken) {
      setFeedback({ ok: false, text: 'Sign in with Google first to send this email.' });
      return;
    }
    setSending(true);
    setFeedback(null);
    try {
      const res = await onConfirmSend({
        to: to.trim(),
        subject: subject.trim(),
        body,
        contextLabel: draft.contextLabel,
      });
      setFeedback({ ok: res.ok, text: res.detail });
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gmail-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-lg">
        <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white">
          <div className="flex items-center gap-2.5">
            <Mail className="w-4 h-4 text-amber-700" aria-hidden="true" />
            <h2 id="gmail-modal-title" className="font-display text-base font-semibold text-slate-900">
              Confirm Email Delivery via Gmail
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            aria-label="Close email confirmation dialog"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSend} className="p-6 space-y-4">
          <p className="text-xs text-slate-600">
            Review the recipient and message details below before sending ({draft.contextLabel}).
          </p>

          {/* Google Sign-In Status */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-3">
            {hasToken && gmailUser ? (
              <>
                <div className="text-xs">
                  <span className="font-semibold text-emerald-700">Gmail connected</span>
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                  <span className="font-mono text-slate-700">{gmailUser.email}</span>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline whitespace-nowrap shrink-0"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <>
                <span className="text-xs text-slate-600">
                  Connect your Google account to send directly via Gmail:
                </span>
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2.5 px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md shadow-xs whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                >
                  <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
                </button>
              </>
            )}
          </div>

          <div>
            <label htmlFor="gmail-to" className="block text-xs font-medium text-slate-700 mb-1">
              Recipient Email (To)
            </label>
            <input
              id="gmail-to"
              type="email"
              required
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            />
          </div>

          <div>
            <label htmlFor="gmail-subject" className="block text-xs font-medium text-slate-700 mb-1">
              Subject
            </label>
            <input
              id="gmail-subject"
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            />
          </div>

          <div>
            <label htmlFor="gmail-body" className="block text-xs font-medium text-slate-700 mb-1">
              Message Preview
            </label>
            <textarea
              id="gmail-body"
              rows={7}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            />
          </div>

          {feedback && (
            <p
              aria-live="polite"
              className={`text-xs font-mono ${feedback.ok ? 'text-emerald-700' : 'text-red-700'}`}
            >
              {feedback.text}
            </p>
          )}

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending || !hasToken}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              {sending ? 'Sending Email...' : 'Confirm & Send Email'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
