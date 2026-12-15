import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  DatabaseBackup,
  Download,
  KeyRound,
  Minus,
  Monitor,
  Moon,
  Plus,
  Save,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';
import useEscapeKey from '../hooks/useEscapeKey.js';
import api, {
  extractErrorMessage,
  getAccessSecret,
  setAccessSecret,
  toastBus,
} from '../lib/api.js';
import cacheStore, { getClientISTDateString } from '../lib/cacheStore.js';
import useSWRQuery from '../lib/useSWRQuery.js';

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [dailyTarget, setDailyTarget] = useState(3);
  const [quietHoursStart, setQuietHoursStart] = useState('22:30');
  const [quietHoursEnd, setQuietHoursEnd] = useState('06:30');
  const [secretInput, setSecretInput] = useState(() => getAccessSecret());
  const [saving, setSaving] = useState(false);

  // Backup / Restore state
  const fileInputRef = useRef(null);
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [pendingBackup, setPendingBackup] = useState(null);

  useEscapeKey(
    Boolean(pendingBackup),
    () => {
      if (!restoring) setPendingBackup(null);
    },
    { closeInTextarea: true }
  );

  const { data: settings, refetch } = useSWRQuery(
    '/settings',
    async () => (await api.get('/settings')).data.data
  );

  useEffect(() => {
    if (!settings) return;
    if (typeof settings.dailyTarget === 'number') {
      setDailyTarget(settings.dailyTarget);
    }
    if (settings.quietHoursStart) setQuietHoursStart(settings.quietHoursStart);
    if (settings.quietHoursEnd) setQuietHoursEnd(settings.quietHoursEnd);
  }, [settings]);

  const persistSettings = async (payload) => {
    setSaving(true);
    try {
      await api.post('/settings', payload);
      refetch();
      toastBus.emit({
        type: 'success',
        title: 'Settings Saved',
        message: 'Workspace preferences updated.',
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Save Failed',
        message: extractErrorMessage(err),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDailyTargetStep = async (delta) => {
    const next = Math.max(1, Math.min(20, dailyTarget + delta));
    setDailyTarget(next);
    await persistSettings({ dailyTarget: next });
  };

  const handleThemeSelect = async (mode) => {
    setTheme(mode);
    await persistSettings({ theme: mode });
  };

  const handleSaveSecret = () => {
    setAccessSecret(secretInput.trim());
    toastBus.emit({
      type: 'success',
      title: 'Access Secret Stored',
      message: 'Saved to localStorage for all write mutations.',
    });
  };

  const handleTestNotification = async () => {
    if (typeof Notification === 'undefined') {
      toastBus.emit({
        type: 'warning',
        title: 'Unsupported',
        message: 'Browser notifications are not supported in this browser.',
      });
      return;
    }

    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
    }

    if (perm === 'granted') {
      new Notification('DevPath Notification Test', {
        body: 'IST reminders and Pomodoro alerts are active.',
      });
      toastBus.emit({
        type: 'success',
        title: 'Notification Sent',
        message: 'Browser notification permission is granted.',
      });
    } else {
      toastBus.emit({
        type: 'warning',
        title: 'Permission Denied',
        message: 'Enable notifications in browser site settings.',
      });
    }
  };

  const handleDownloadBackup = async () => {
    setExporting(true);
    try {
      const res = await api.get('/settings/export-backup');
      const backupPayload = res.data?.data;
      const jsonStr = JSON.stringify(backupPayload, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `devpath-backup-${getClientISTDateString()}.json`;
      link.click();
      URL.revokeObjectURL(url);

      toastBus.emit({
        type: 'success',
        title: 'Full Backup Exported',
        message: 'Saved complete JSON snapshot to your downloads.',
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Backup Export Failed',
        message: extractErrorMessage(err),
      });
    } finally {
      setExporting(false);
    }
  };

  const handleBackupFileSelected = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed?.version !== '2.0' || !parsed?.data || typeof parsed.data !== 'object') {
        throw new Error('Invalid backup file format. Expected DevPath v2.0 JSON.');
      }
      if (
        !Array.isArray(parsed.data.roadmaps) ||
        !Array.isArray(parsed.data.dsaProblems) ||
        !Array.isArray(parsed.data.notes)
      ) {
        throw new Error('Backup JSON is missing required workspace collections.');
      }

      setPendingBackup({
        fileName: file.name,
        payload: parsed,
        counts: {
          roadmaps: parsed.data.roadmaps.length,
          dsaProblems: parsed.data.dsaProblems.length,
          notes: parsed.data.notes.length,
          roadmapTasks: parsed.data.roadmapTasks?.length ?? 0,
          revisions: parsed.data.revisionSchedules?.length ?? 0,
        },
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Invalid Backup File',
        message: err.message || 'Could not parse backup JSON file.',
      });
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup) return;
    setRestoring(true);
    try {
      await api.post('/settings/import-backup', pendingBackup.payload);
      cacheStore.clearAll();
      setPendingBackup(null);
      refetch();
      toastBus.emit({
        type: 'success',
        title: 'Workspace Restored',
        message: `Restored ${pendingBackup.counts.roadmaps} roadmaps, ${pendingBackup.counts.dsaProblems} DSA problems, and ${pendingBackup.counts.notes} notes.`,
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Restore Failed',
        message: extractErrorMessage(err),
      });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-[var(--dp-text)]">Settings</h1>
        <p className="text-sm text-[var(--dp-text-secondary)]">
          Configure your 5-Day IST daily target, color theme, quiet hours, backups, and API access secret.
        </p>
      </div>

      {/* Theme Switcher */}
      <section className="dp-card rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-bold text-[var(--dp-text)]">Appearance</h2>
        <div className="grid grid-cols-3 gap-3">
          {[
            { id: 'dark', label: 'Dark', icon: Moon },
            { id: 'light', label: 'Light', icon: Sun },
            { id: 'system', label: 'System', icon: Monitor },
          ].map((item) => {
            const Icon = item.icon;
            const active = theme === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleThemeSelect(item.id)}
                className={`flex items-center justify-center gap-2 py-3 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#3B8266]/15 border-[#3B8266] text-[#52A683]'
                    : 'dp-card-alt text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Daily Target Stepper */}
      <section className="dp-card rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[var(--dp-text)]">
            Daily Streak Target (Mon–Fri IST)
          </h2>
          <p className="text-xs text-[var(--dp-text-secondary)] mt-0.5">
            Minimum completed roadmap tasks per weekday to maintain your streak.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => handleDailyTargetStep(-1)}
            disabled={dailyTarget <= 1 || saving}
            className="p-2.5 rounded-xl dp-card-alt text-[var(--dp-text)] hover:border-[#3B8266] disabled:opacity-40 cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
          <span className="w-12 text-center text-xl font-bold font-mono text-[#52A683]">
            {dailyTarget}
          </span>
          <button
            type="button"
            onClick={() => handleDailyTargetStep(1)}
            disabled={dailyTarget >= 20 || saving}
            className="p-2.5 rounded-xl dp-card-alt text-[var(--dp-text)] hover:border-[#3B8266] disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Quiet Hours & Browser Notifications */}
      <section className="dp-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--dp-text)]">
              Quiet Hours &amp; Notifications
            </h2>
            <p className="text-xs text-[var(--dp-text-secondary)]">
              IST quiet window where study reminders stay silent.
            </p>
          </div>
          <button
            type="button"
            onClick={handleTestNotification}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl dp-card-alt text-xs font-semibold text-[#52A683] hover:border-[#3B8266]/50 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" /> Test Notification
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs text-[var(--dp-text-secondary)] mb-1">
              Start (HH:mm IST)
            </label>
            <input
              type="time"
              value={quietHoursStart}
              onChange={(e) => setQuietHoursStart(e.target.value)}
              className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm font-mono text-[var(--dp-text)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--dp-text-secondary)] mb-1">
              End (HH:mm IST)
            </label>
            <input
              type="time"
              value={quietHoursEnd}
              onChange={(e) => setQuietHoursEnd(e.target.value)}
              className="w-full px-3 py-2 rounded-xl dp-card-alt text-sm font-mono text-[var(--dp-text)]"
            />
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => persistSettings({ quietHoursStart, quietHoursEnd })}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> Save Quiet Hours
          </button>
        </div>
      </section>

      {/* Data Portability & Local Backup */}
      <section className="dp-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <DatabaseBackup className="w-4 h-4 text-[#52A683]" />
          <h2 className="text-base font-bold text-[var(--dp-text)]">
            Data Portability &amp; Local Backup
          </h2>
        </div>
        <p className="text-xs text-[var(--dp-text-secondary)]">
          Export your complete workspace (roadmaps, tasks, DSA bank, notes, flashcards, focus logs, and projects) as a portable JSON file, or restore from an earlier snapshot.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={exporting}
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Exporting...' : 'Download Full Backup (.json)'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleBackupFileSelected}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl dp-card-alt border border-[var(--dp-border)] hover:border-[#D99B42]/50 text-xs font-semibold text-[var(--dp-text)] transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#D99B42]" />
            Restore from Backup (.json)
          </button>
        </div>
      </section>

      {/* App Access Secret */}
      <section className="dp-card rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#D99B42]" />
          <h2 className="text-base font-bold text-[var(--dp-text)]">
            App Access Secret
          </h2>
        </div>
        <p className="text-xs text-[var(--dp-text-secondary)]">
          Stored locally in <code className="font-mono">localStorage</code> and sent as{' '}
          <code className="font-mono">x-app-access-secret</code> on all write operations.
        </p>
        <div className="flex gap-2">
          <input
            type="password"
            value={secretInput}
            onChange={(e) => setSecretInput(e.target.value)}
            placeholder="Enter APP_ACCESS_SECRET..."
            className="flex-1 px-3 py-2 rounded-xl dp-card-alt font-mono text-sm text-[var(--dp-text)]"
          />
          <button
            type="button"
            onClick={handleSaveSecret}
            className="px-4 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer"
          >
            Save Secret
          </button>
        </div>
      </section>

      {/* Restore Confirmation Warning Modal */}
      {pendingBackup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={() => !restoring && setPendingBackup(null)}
        >
          <div
            className="w-full max-w-md dp-card rounded-2xl p-6 space-y-4 shadow-2xl border border-[#D46A5E]/45"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[#D46A5E]">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-bold text-[var(--dp-text)]">
                  Confirm Full Workspace Restore
                </h3>
              </div>
              <button
                type="button"
                disabled={restoring}
                onClick={() => setPendingBackup(null)}
                className="p-1 rounded-lg text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--dp-text-secondary)] leading-relaxed">
              Restoring from <strong className="text-[var(--dp-text)]">{pendingBackup.fileName}</strong> will permanently replace all current workspace records in your database.
            </p>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="dp-card-alt rounded-xl p-3 text-center">
                <p className="text-lg font-bold font-mono text-[#52A683]">
                  {pendingBackup.counts.roadmaps}
                </p>
                <p className="text-[11px] text-[var(--dp-text-secondary)]">Roadmaps</p>
              </div>
              <div className="dp-card-alt rounded-xl p-3 text-center">
                <p className="text-lg font-bold font-mono text-[#D99B42]">
                  {pendingBackup.counts.dsaProblems}
                </p>
                <p className="text-[11px] text-[var(--dp-text-secondary)]">DSA Problems</p>
              </div>
              <div className="dp-card-alt rounded-xl p-3 text-center">
                <p className="text-lg font-bold font-mono text-[var(--dp-text)]">
                  {pendingBackup.counts.notes}
                </p>
                <p className="text-[11px] text-[var(--dp-text-secondary)]">Notes</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={restoring}
                onClick={() => setPendingBackup(null)}
                className="px-4 py-2 rounded-xl dp-card-alt text-xs font-semibold text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={handleConfirmRestore}
                className="px-4 py-2 rounded-xl bg-[#D46A5E] hover:opacity-90 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {restoring ? 'Restoring...' : 'Replace & Restore Backup'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
