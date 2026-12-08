import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { AlertsView } from './components/AlertsView.tsx';
import { DailyArticlesView } from './components/DailyArticlesView.tsx';
import { type EmailDraft, GmailDeliveryModal } from './components/GmailDeliveryModal.tsx';
import { MinibotView } from './components/MinibotView.tsx';
import { MonitorView } from './components/MonitorView.tsx';
import { NavigatorView } from './components/NavigatorView.tsx';
import { PlaybookView } from './components/PlaybookView.tsx';
import { RightGuidanceDock } from './components/RightGuidanceDock.tsx';
import { RunnerView } from './components/RunnerView.tsx';
import { type NavSection, SidebarNav } from './components/SidebarNav.tsx';
import { ThresholdsView } from './components/ThresholdsView.tsx';
import { TopBar } from './components/TopBar.tsx';
import { formatAlertJson, getTierLabel } from './engine/macroMonitor.ts';
import { type DigestTimeframe, TIMEFRAME_SUMMARIES } from './engine/minibotDigest.ts';
import {
  getCachedGmailToken,
  googleSignInForGmail,
  initGmailAuth,
  signOutGmail,
} from './lib/gmailAuth.ts';
import type {
  AlertConfig,
  MacroAlert,
  MonitorDashboardState,
  NotificationRecord,
  SnapshotInputOverride,
} from './types/macro.ts';

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('monitor');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [guidanceOpen, setGuidanceOpen] = useState(false);
  const [state, setState] = useState<MonitorDashboardState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [gmailUser, setGmailUser] = useState<User | null>(null);
  const [gmailToken, setGmailToken] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState<EmailDraft | null>(null);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error(`Server returned HTTP ${res.status}`);
      const data = (await res.json()) as MonitorDashboardState;
      setState(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to connect to monitor API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchState();
    const timer = setInterval(() => {
      void fetchState();
    }, 15000);
    return () => clearInterval(timer);
  }, [fetchState]);

  useEffect(() => {
    if (!emailDraft) return;
    const unsubscribe = initGmailAuth(
      (user, token) => {
        setGmailUser(user);
        setGmailToken(token);
      },
      (user) => {
        setGmailUser(user);
        setGmailToken(null);
      }
    );
    return () => unsubscribe();
  }, [emailDraft]);

  const handleRunCheck = async () => {
    setIsRunning(true);
    try {
      const res = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'once', bypass_cooldown: false }),
      });
      if (res.ok) {
        const data = (await res.json()) as { state: MonitorDashboardState };
        setState(data.state);
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleEvaluateCustom = async (
    override: SnapshotInputOverride,
    bypassCooldown: boolean
  ) => {
    setIsRunning(true);
    try {
      const res = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'manual_eval',
          override,
          bypass_cooldown: bypassCooldown,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { state: MonitorDashboardState };
        setState(data.state);
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleSimulateFromPlaybook = async (override: SnapshotInputOverride) => {
    await handleEvaluateCustom(override, true);
    setActiveSection('monitor');
  };

  const handleSaveConfig = async (nextConfig: AlertConfig) => {
    const res = await fetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextConfig),
    });
    const data = (await res.json()) as {
      ok: boolean;
      error?: string;
      errors?: Record<string, string>;
      state?: MonitorDashboardState;
    };
    if (res.ok && data.state) {
      setState(data.state);
    }
    return { ok: data.ok, error: data.error, errors: data.errors };
  };

  const handleResetConfig = async () => {
    const res = await fetch('/api/config/reset', { method: 'POST' });
    if (res.ok) {
      const data = (await res.json()) as { state: MonitorDashboardState };
      setState(data.state);
    }
  };

  const handleSaveWebhook = async (webhookUrl: string) => {
    const res = await fetch('/api/webhook/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ webhook_url: webhookUrl }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      detail: string;
      state?: MonitorDashboardState;
    };
    if (data.state) {
      setState(data.state);
    }
    return { ok: data.ok, detail: data.detail };
  };

  const handleClearWebhook = async () => {
    const res = await fetch('/api/webhook/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clear: true }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      detail: string;
      state?: MonitorDashboardState;
    };
    if (data.state) {
      setState(data.state);
    }
    return { ok: data.ok, detail: data.detail };
  };

  const handleTestWebhook = async (webhookUrl: string) => {
    const res = await fetch('/api/webhook/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ webhook_url: webhookUrl }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      mode: string;
      detail: string;
      state?: MonitorDashboardState;
    };
    if (data.state) {
      setState(data.state);
    }
    return { ok: data.ok, mode: data.mode, detail: data.detail };
  };

  const handleClearAlerts = async () => {
    const res = await fetch('/api/alerts/clear', { method: 'POST' });
    if (res.ok) {
      const data = (await res.json()) as { state: MonitorDashboardState };
      setState(data.state);
    }
  };

  const handleToggleScheduler = async (running: boolean, intervalSeconds: number) => {
    const res = await fetch('/api/scheduler', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ running, interval_seconds: intervalSeconds }),
    });
    if (res.ok) {
      await fetchState();
    }
  };

  const handlePostDigest = async (
    timeframe: DigestTimeframe,
    options?: {
      maxVideoMinutes?: number;
      includeLiveVideos?: boolean;
      withNavigator?: boolean;
    }
  ) => {
    const res = await fetch('/api/digest/post', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        timeframe,
        max_video_minutes: options?.maxVideoMinutes ?? 30,
        include_live_videos: options?.includeLiveVideos ?? true,
        with_navigator: options?.withNavigator ?? false,
      }),
    });
    const data = (await res.json()) as { ok: boolean; mode: string; detail: string };
    return { ok: data.ok, mode: data.mode, detail: data.detail };
  };

  const handleOpenEmailAlert = (alert: MacroAlert) => {
    setEmailDraft({
      to: 'mutuatechplug@gmail.com',
      subject: `[MARC Gold · ${getTierLabel(alert.tier)}] ${alert.title}`,
      body: [
        `Rule: ${alert.cooldown_key}`,
        `Metric: ${alert.metric_label} = ${alert.metric_value} (Threshold: ${alert.threshold_value})`,
        `Unverified / Stale Fallback: ${alert.is_fallback ? 'YES — DO NOT ACT ON STALE DATA' : 'No'}`,
        '',
        alert.message,
        '',
        'Validated JSON Payload:',
        formatAlertJson(alert),
      ].join('\n'),
      contextLabel: `${getTierLabel(alert.tier)} Alert`,
    });
  };

  const handleOpenEmailDigest = (timeframe: DigestTimeframe, digestText: string) => {
    const item = TIMEFRAME_SUMMARIES[timeframe];
    setEmailDraft({
      to: 'mutuatechplug@gmail.com',
      subject: `MARC Gold & Fed Minibot Digest — ${item.label}`,
      body: digestText,
      contextLabel: `${item.commandTag} Digest`,
    });
  };

  const handleOpenEmailDailyArticles = (subject: string, body: string) => {
    setEmailDraft({
      to: 'mutuatechplug@gmail.com',
      subject,
      body,
      contextLabel: 'Daily Domain Articles',
    });
  };

  const handleToggleAutoPostArticles = async (enabled: boolean) => {
    const res = await fetch('/api/articles/autopost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    if (res.ok) {
      await fetchState();
    }
  };

  const handleLogMonthlyEvent = async (input: {
    category: string;
    headline: string;
    surprise: string;
    yield_bps: number;
    dxy_delta: number;
    source_url?: string;
  }) => {
    const res = await fetch('/api/monthly-cycle/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = (await res.json()) as {
      ok: boolean;
      detail?: string;
      state?: MonitorDashboardState;
      evaluation?: { policy_tilt: string; gold_implication: string };
    };
    if (res.ok && data.state) {
      setState(data.state);
      return {
        ok: true,
        detail: data.evaluation
          ? `[${data.evaluation.policy_tilt}] ${data.evaluation.gold_implication}`
          : 'Monthly macro trigger logged.',
      };
    }
    return {
      ok: false,
      detail: data.detail || 'Failed to log monthly event.',
    };
  };

  const handleGoogleSignIn = async () => {
    const result = await googleSignInForGmail();
    if (result) {
      setGmailUser(result.user);
      setGmailToken(result.accessToken);
    }
  };

  const handleGmailSignOut = async () => {
    await signOutGmail();
    setGmailUser(null);
    setGmailToken(null);
  };

  const handleConfirmSendEmail = async (finalDraft: EmailDraft) => {
    const token = gmailToken || getCachedGmailToken();
    if (!token) {
      return { ok: false, detail: 'Please sign in with Google before sending.' };
    }
    const res = await fetch('/api/gmail/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        to: finalDraft.to,
        subject: finalDraft.subject,
        text: finalDraft.body,
      }),
    });
    const data = (await res.json()) as { ok: boolean; detail: string };
    return { ok: data.ok, detail: data.detail };
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 overflow-x-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-slate-900 focus:text-white focus:rounded-md focus:text-sm"
      >
        Skip to main content
      </a>

      <SidebarNav
        activeSection={activeSection}
        onSelect={setActiveSection}
        alertCount={state?.alerts.length ?? 0}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeSection={activeSection}
          lastRunAt={state?.scheduler.last_run_at ?? null}
          isRunning={isRunning}
          mobileNavOpen={mobileNavOpen}
          onRunCheck={handleRunCheck}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onSelectNotification={(item: NotificationRecord) => {
            if (item.category === 'automated_monitor') {
              setActiveSection('alerts');
            } else if (item.category === 'monthly_cycle' || item.category === 'minibot_digest') {
              setActiveSection('minibot');
            } else if (item.category === 'daily_articles') {
              setActiveSection('articles');
            } else {
              setActiveSection('monitor');
            }
          }}
        />

        <div className="flex-1 flex min-w-0">
          <main id="main-content" className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto min-w-0">
            {loading && !state ? (
              <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-4">
                <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div className="h-20 bg-slate-100 rounded animate-pulse" />
                  <div className="h-20 bg-slate-100 rounded animate-pulse" />
                  <div className="h-20 bg-slate-100 rounded animate-pulse" />
                  <div className="h-20 bg-slate-100 rounded animate-pulse" />
                </div>
              </div>
            ) : loadError && !state ? (
              <div
                role="alert"
                className="bg-white border border-red-200 rounded-lg p-6 text-sm text-red-800"
              >
                <p className="font-semibold">Unable to load MARC Gold monitor state</p>
                <p className="mt-1 text-red-700">{loadError}</p>
                <button
                  type="button"
                  onClick={fetchState}
                  className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md"
                >
                  Retry Connection
                </button>
              </div>
            ) : state ? (
              <>
                {activeSection === 'monitor' && (
                  <MonitorView
                    state={state}
                    isRunning={isRunning}
                    onEvaluateCustom={handleEvaluateCustom}
                    onResetRun={handleRunCheck}
                    onNavigateToAlerts={() => setActiveSection('alerts')}
                  />
                )}
                {activeSection === 'navigator' && (
                  <NavigatorView onNavigate={setActiveSection} />
                )}
                {activeSection === 'articles' && (
                  <DailyArticlesView
                    scheduler={state.scheduler}
                    snapshot={state.snapshot}
                    dfii10Series={state.dfii10_series}
                    onEmailDailyDigest={handleOpenEmailDailyArticles}
                    onToggleAutoPost={handleToggleAutoPostArticles}
                    onOpenGuidance={() => setGuidanceOpen(true)}
                  />
                )}
                {activeSection === 'minibot' && (
                  <MinibotView
                    scheduler={state.scheduler}
                    snapshot={state.snapshot}
                    monthlyCycle={state.monthly_cycle}
                    onPostDigest={handlePostDigest}
                    onEmailDigest={handleOpenEmailDigest}
                    onOpenDailyArticles={() => setActiveSection('articles')}
                    onLogMonthlyEvent={handleLogMonthlyEvent}
                  />
                )}
                {activeSection === 'alerts' && (
                  <AlertsView
                    alerts={state.alerts}
                    scheduler={state.scheduler}
                    defaultCooldownMinutes={state.config.default_cooldown_minutes}
                    snapshot={state.snapshot}
                    config={state.config}
                    onTestWebhook={handleTestWebhook}
                    onSaveWebhook={handleSaveWebhook}
                    onClearWebhook={handleClearWebhook}
                    onClearAlerts={handleClearAlerts}
                    onEmailAlert={handleOpenEmailAlert}
                  />
                )}
                {activeSection === 'thresholds' && (
                  <ThresholdsView
                    config={state.config}
                    sources={state.config_sources}
                    scheduler={state.scheduler}
                    onSaveConfig={handleSaveConfig}
                    onResetConfig={handleResetConfig}
                  />
                )}
                {activeSection === 'playbook' && (
                  <PlaybookView
                    snapshot={state.snapshot}
                    onSimulateScenario={handleSimulateFromPlaybook}
                  />
                )}
                {activeSection === 'runner' && (
                  <RunnerView
                    scheduler={state.scheduler}
                    runLogs={state.run_logs}
                    onRunOnce={handleRunCheck}
                    isRunning={isRunning}
                    onToggleScheduler={handleToggleScheduler}
                  />
                )}
              </>
            ) : null}
          </main>

          <RightGuidanceDock
            open={guidanceOpen}
            onToggleOpen={() => setGuidanceOpen((prev) => !prev)}
            activeSection={activeSection}
            onNavigate={setActiveSection}
            snapshot={state?.snapshot ?? null}
            alerts={state?.alerts ?? []}
            monthlyCycle={state?.monthly_cycle}
          />
        </div>
      </div>

      <GmailDeliveryModal
        draft={emailDraft}
        gmailUser={gmailUser}
        hasToken={Boolean(gmailToken)}
        onGoogleSignIn={handleGoogleSignIn}
        onSignOut={handleGmailSignOut}
        onConfirmSend={handleConfirmSendEmail}
        onClose={() => setEmailDraft(null)}
      />
    </div>
  );
}
