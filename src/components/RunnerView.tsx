import { useState } from 'react';
import { Pause, Play, RefreshCw } from 'lucide-react';
import type { RunLogEntry, SchedulerState } from '../types/macro.ts';

interface RunnerViewProps {
  scheduler: SchedulerState;
  runLogs: RunLogEntry[];
  isRunning: boolean;
  onRunOnce: () => Promise<void>;
  onToggleScheduler: (running: boolean, intervalSeconds: number) => Promise<void>;
}

const INTERVAL_OPTIONS = [
  { label: '30 seconds', value: 30 },
  { label: '60 seconds', value: 60 },
  { label: '300 seconds (5m default)', value: 300 },
  { label: '900 seconds (15m)', value: 900 },
];

export function RunnerView({
  scheduler,
  runLogs,
  isRunning,
  onRunOnce,
  onToggleScheduler,
}: RunnerViewProps) {
  const [selectedInterval, setSelectedInterval] = useState(scheduler.interval_seconds);
  const [updatingLoop, setUpdatingLoop] = useState(false);

  const handleToggle = async () => {
    setUpdatingLoop(true);
    try {
      await onToggleScheduler(!scheduler.running, selectedInterval);
    } finally {
      setUpdatingLoop(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Scheduler Status & Controls */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Scheduled Runner & Atomic State
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Executes one-shot checks or interval loop cycles with lock-file protection and atomic JSON persistence.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onRunOnce}
              disabled={isRunning}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <RefreshCw className={`w-4 h-4 ${isRunning ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Run Once</span>
            </button>

            <button
              type="button"
              onClick={handleToggle}
              disabled={updatingLoop}
              className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white rounded-md whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                scheduler.running
                  ? 'bg-red-700 hover:bg-red-800'
                  : 'bg-slate-900 hover:bg-slate-800'
              }`}
            >
              {scheduler.running ? (
                <>
                  <Pause className="w-4 h-4" aria-hidden="true" />
                  <span>Pause Loop</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" aria-hidden="true" />
                  <span>Start Loop</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <div className="text-xs text-slate-500">Loop Status</div>
            <div
              aria-live="polite"
              className={`mt-1 text-sm font-semibold ${
                scheduler.running ? 'text-emerald-700' : 'text-slate-700'
              }`}
            >
              {scheduler.running ? 'Active interval loop' : 'Paused (manual --once)'}
            </div>
          </div>

          <div>
            <label htmlFor="runner-interval-select" className="block text-xs text-slate-500">
              Loop Interval (MACRO_INTERVAL_SECONDS)
            </label>
            <select
              id="runner-interval-select"
              value={selectedInterval}
              onChange={async (e) => {
                const nextVal = Number(e.target.value);
                setSelectedInterval(nextVal);
                if (scheduler.running) {
                  await onToggleScheduler(true, nextVal);
                }
              }}
              className="mt-1 w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              {INTERVAL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="text-xs text-slate-500">Runner Lock File</div>
            <div className="mt-1 font-mono text-sm text-slate-800">
              {scheduler.lock_active ? 'Locked (cycle active)' : 'Unlocked (idle)'}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">Next Scheduled Run</div>
            <div className="mt-1 font-mono text-sm text-slate-800 tabular-nums">
              {scheduler.next_run_at
                ? new Date(scheduler.next_run_at).toLocaleTimeString()
                : 'Manual trigger only'}
            </div>
          </div>
        </div>
      </section>

      {/* Structured Run Execution Logs */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Execution Log History
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Structured cycle outcomes persisted atomically to logs/runner_events.json
          </p>
        </div>

        {runLogs.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No execution cycles logged yet. Click Run Once to execute a cycle.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-6">Timestamp</th>
                  <th className="py-2.5 px-4">Mode</th>
                  <th className="py-2.5 px-4">DFII10 Adapter</th>
                  <th className="py-2.5 px-4 text-right">Emitted</th>
                  <th className="py-2.5 px-4 text-right">Suppressed</th>
                  <th className="py-2.5 px-4 text-right">Duration</th>
                  <th className="py-2.5 px-6">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {runLogs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-6 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {entry.timestamp.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {entry.mode}
                    </td>
                    <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                      <span
                        className={
                          entry.dfii10_status === 'live'
                            ? 'text-emerald-700 font-medium'
                            : 'text-amber-700 font-medium'
                        }
                      >
                        {entry.dfii10_status === 'live' ? 'Live FRED' : 'Fallback'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-900 text-right tabular-nums">
                      {entry.alerts_emitted}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500 text-right tabular-nums">
                      {entry.alerts_suppressed}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500 text-right tabular-nums whitespace-nowrap">
                      {entry.duration_ms} ms
                    </td>
                    <td className="py-2.5 px-6 text-xs text-slate-600">{entry.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
