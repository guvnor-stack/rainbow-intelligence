import { useEffect, useState } from 'react';
import { Bell, BellOff, Save } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useNotificationSettings } from '@/lib/hooks';
import type { NotificationSettings } from '@/lib/types';
import { EmptyState, PageHeader } from '@/components/ui';

const TOGGLES: { key: keyof NotificationSettings; label: string; hint: string }[] = [
  { key: 'notify_new_signal', label: 'New signal', hint: 'Message when a signal is generated' },
  { key: 'notify_win', label: 'Signal won', hint: 'Message when a signal is verified as a win' },
  { key: 'notify_loss', label: 'Signal lost', hint: 'Message when a signal is verified as a loss' },
  { key: 'notify_streak_alert', label: 'Streak alerts', hint: 'Message when a long streak is detected' },
];

export default function DiscordSettings() {
  const { settings, loading, reload } = useNotificationSettings();
  const [webhookUrl, setWebhookUrl] = useState('');
  const [toggles, setToggles] = useState({
    notify_new_signal: true,
    notify_win: true,
    notify_loss: true,
    notify_streak_alert: true,
  });
  const [enabled, setEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setWebhookUrl(settings.webhook_url ?? '');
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
    setSaving(true);
    setError(null);
    if (webhookUrl && !webhookUrl.startsWith('https://discord.com/api/webhooks/')) {
      setError('Please paste a valid Discord webhook URL (starts with https://discord.com/api/webhooks/).');
      setSaving(false);
      return;
    }
    const row = {
      webhook_url: webhookUrl || null,
      enabled: enabled && !!webhookUrl,
      ...toggles,
      updated_at: new Date().toISOString(),
    };
    const { error: err } = settings
      ? await supabase.from('notification_settings').update(row).eq('id', settings.id)
      : await supabase.from('notification_settings').insert(row);
    if (err) setError(err.message);
    else {
      setSavedMsg('Notification settings saved.');
      await reload();
      setTimeout(() => setSavedMsg(null), 2500);
    }
    setSaving(false);
  }

  if (loading) return <EmptyState message="Loading settings..." />;

  return (
    <div>
      <PageHeader
        title="Discord Notifications"
        subtitle="Push signals and results to your Discord channel"
      />

      <div className="max-w-2xl space-y-4">
        <div className="card p-4">
          <label className="text-sm font-medium text-slate-200">Discord webhook URL</label>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            In Discord: Server Settings → Integrations → Webhooks → New Webhook → Copy URL. The
            worker posts messages to this URL. Stored securely and only used server-side.
          </p>
          <input
            className="input-dark mt-3 font-mono text-xs"
            placeholder="https://discord.com/api/webhooks/..."
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            type="url"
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
                <p className="text-[11px] text-slate-500">Master switch for all Discord messages</p>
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
              <div key={String(key)} className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-200">{label}</p>
                  <p className="text-[11px] text-slate-500">{hint}</p>
                </div>
                <button
                  onClick={() => setToggles({ ...toggles, [key]: !toggles[key as keyof typeof toggles] })}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                    toggles[key as keyof typeof toggles] ? 'bg-blue-500' : 'bg-ink-600'
                  }`}
                  aria-label={`Toggle ${label}`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${
                      toggles[key as keyof typeof toggles] ? 'left-[1.375rem]' : 'left-0.5'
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

        <button className="btn-primary w-full sm:w-auto" onClick={save} disabled={saving}>
          <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save settings'}
        </button>
      </div>
    </div>
  );
}
