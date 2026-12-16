import { useEffect, useState } from 'react';
import { Bell, BellOff, Save, Send } from 'lucide-react';
import { useNotificationSettings } from '@/lib/hooks';
import { saveDiscordSettings, testDiscordWebhook } from '@/lib/db';
import { PageHeader } from '@/components/ui';

const TOGGLES = [
  { key: 'notify_new_signal', label: 'New signal', hint: 'Alert when a signal is tracked' },
  { key: 'notify_win', label: 'Signal won', hint: 'Alert when a signal is verified as a win' },
  { key: 'notify_loss', label: 'Signal lost', hint: 'Alert when a signal is verified as a loss' },
  { key: 'notify_streak_alert', label: 'Streak alerts', hint: 'Alert when a 4+ colour streak is detected' },
] as const;

export default function DiscordSettings() {
  const { settings, reload } = useNotificationSettings();
  const [webhookUrl, setWebhookUrl] = useState('');
  const [toggles, setToggles] = useState({
    notify_new_signal: true,
    notify_win: true,
    notify_loss: true,
    notify_streak_alert: true,
  });
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setEnabled(settings.enabled);
      setToggles({
        notify_new_signal: settings.notify_new_signal,
        notify_win: settings.notify_win,
        notify_loss: settings.notify_loss,
        notify_streak_alert: settings.notify_streak_alert,
      });
    }
  }, [settings]);

  async function save() {
    setError(null);
    setSavedMsg(null);
    if (webhookUrl && !webhookUrl.trim().startsWith('https://discord.com/api/webhooks/')) {
      setError('Please paste a valid Discord webhook URL (starts with https://discord.com/api/webhooks/).');
      return;
    }
    setBusy(true);
    const res = await saveDiscordSettings({
      webhook_url: webhookUrl.trim() || null,
      enabled,
      ...toggles,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Failed to save settings.');
      return;
    }
    setWebhookUrl('');
    await reload();
    setSavedMsg('Notification settings saved safely on Supabase.');
    setTimeout(() => setSavedMsg(null), 3000);
  }

  async function sendTest() {
    setError(null);
    setSavedMsg(null);
    setBusy(true);
    const res = await testDiscordWebhook(webhookUrl.trim() || undefined);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not send test alert.');
      return;
    }
    setSavedMsg('Test alert sent to Discord!');
    setTimeout(() => setSavedMsg(null), 3000);
  }

  return (
    <div>
      <PageHeader
        title="Discord Notifications"
        subtitle="Server-side Discord channel alerts via Supabase Edge Functions"
      />

      <div className="max-w-2xl space-y-4">
        <div className="card p-4">
          <div className="flex items-center justify-between gap-2">
            <label className="text-sm font-medium text-slate-200">Discord webhook URL</label>
            {settings?.webhook_configured && (
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                Webhook saved on server
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            In Discord: Server Settings → Integrations → Webhooks → New Webhook → Copy URL.
          </p>
          <input
            className="input-dark mt-3 font-mono text-xs"
            placeholder={
              settings?.webhook_configured
                ? 'Configured on server (leave blank to keep existing URL)'
                : 'https://discord.com/api/webhooks/...'
            }
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            type="password"
          />
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              {enabled ? (
                <Bell className="h-4 w-4 text-emerald-400" />
              ) : (
                <BellOff className="h-4 w-4 text-slate-500" />
              )}
              <div>
                <p className="text-sm font-medium text-white">Notifications enabled</p>
                <p className="text-[11px] text-slate-500">Master switch for Discord alerts</p>
              </div>
            </div>
            <button
              onClick={() => setEnabled(!enabled)}
              className={`relative h-6 w-11 rounded-full transition ${
                enabled ? 'bg-emerald-500' : 'bg-ink-600'
              }`}
              aria-label="Toggle notifications"
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${
                  enabled ? 'left-[1.375rem]' : 'left-0.5'
                }`}
              />
            </button>
          </div>

          <div className="mt-4 space-y-2.5 border-t border-ink-700/60 pt-4">
            {TOGGLES.map(({ key, label, hint }) => (
              <div key={key} className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-200">{label}</p>
                  <p className="text-[11px] text-slate-500">{hint}</p>
                </div>
                <button
                  onClick={() => setToggles({ ...toggles, [key]: !toggles[key] })}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                    toggles[key] ? 'bg-blue-500' : 'bg-ink-600'
                  }`}
                  aria-label={`Toggle ${label}`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${
                      toggles[key] ? 'left-[1.375rem]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </p>
        )}
        {savedMsg && (
          <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            {savedMsg}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button className="btn-primary" onClick={save} disabled={busy}>
            <Save className="h-4 w-4" /> {busy ? 'Saving...' : 'Save settings'}
          </button>
          <button className="btn-ghost" onClick={sendTest} disabled={busy}>
            <Send className="h-4 w-4" /> Send Test Alert
          </button>
        </div>
      </div>
    </div>
  );
}
