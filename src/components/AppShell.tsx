import type { ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  History,
  PieChart,
  Palette,
  Flame,
  Zap,
  BadgeCheck,
  LineChart,
  Bell,
  Terminal,
  Rainbow,
  Menu,
  Upload,
  Radio,
  AlertTriangle,
} from 'lucide-react';
import { useState } from 'react';
import { useKurosoftAutoSync } from '@/lib/hooks';
import { isSupabaseConfigured } from '@/lib/supabase';

const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/live-monitor', label: 'Live Monitor', icon: Radio },
  { to: '/import', label: 'Import History', icon: Upload },
  { to: '/results', label: 'Historical Results', icon: History },
  { to: '/colour-analysis', label: 'Colour Analysis', icon: PieChart },
  { to: '/distribution', label: 'Distribution', icon: Palette },
  { to: '/streaks', label: 'Streak Monitor', icon: Flame },
  { to: '/signals', label: 'Signal Generation', icon: Zap },
  { to: '/verification', label: 'Verification', icon: BadgeCheck },
  { to: '/strategies', label: 'Strategies & Staking', icon: LineChart },
  { to: '/discord', label: 'Notifications', icon: Bell },
  { to: '/system', label: 'Bot & Logs', icon: Terminal },
];

function BrandMark() {
  return (
    <div className="flex items-center gap-2.5 px-3">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-red-500 via-green-500 to-blue-500 shadow-lg shadow-blue-500/20">
        <Rainbow className="h-5 w-5 text-white" />
      </div>
      <div className="leading-tight">
        <p className="font-display text-sm font-semibold tracking-tight text-white">49ja</p>
        <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-blue-400">
          Rainbow Intelligence
        </p>
      </div>
    </div>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <BrandMark />
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                isActive
                  ? 'bg-blue-500/10 text-blue-300 ring-1 ring-blue-500/30'
                  : 'text-slate-400 hover:bg-ink-800 hover:text-slate-200'
              }`
            }
          >
            <Icon className="h-4 w-4" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
        <p className="text-[11px] font-semibold text-emerald-400">Supabase Persistence Active</p>
        <p className="mt-1 text-[11px] leading-relaxed text-emerald-300/75">
          Verified draws save permanently in PostgreSQL. Analytics &amp; staking plans only.
        </p>
      </div>
    </div>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const { syncing, lastResult, lastSyncAt } = useKurosoftAutoSync(15000);

  const active = NAV.find(
    (n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to))
  );

  return (
    <div className="min-h-screen bg-ink-950">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-ink-700/60 bg-ink-900/60 backdrop-blur-md lg:block">
        <SidebarContent />
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 border-r border-ink-700 bg-ink-900 shadow-2xl">
            <SidebarContent onNavigate={() => setMenuOpen(false)} />
          </aside>
        </div>
      )}

      <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-ink-700/60 bg-ink-950/85 px-4 py-3 backdrop-blur-md lg:pl-[17.5rem]">
        <button
          className="btn-ghost !p-2 lg:hidden"
          onClick={() => setMenuOpen(true)}
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="lg:hidden">
          <BrandMark />
        </div>
        <div className="ml-auto flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                syncing ? 'animate-ping bg-amber-400' : 'bg-emerald-400'
              }`}
            />
            {syncing
              ? 'Syncing...'
              : lastResult?.ok === false
                ? 'Sync retrying (15s)'
                : `15s Live${
                    lastSyncAt
                      ? ` · ${lastSyncAt.toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}`
                      : ''
                  }`}
          </span>
          <p className="hidden text-sm font-medium text-slate-400 lg:block">{active?.label}</p>
        </div>
      </header>

      <main className="px-4 pb-28 pt-5 lg:pb-10 lg:pl-[17.5rem] lg:pr-6">
        {!isSupabaseConfigured && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Supabase is not connected yet. Add <b>VITE_SUPABASE_URL</b> and{' '}
              <b>VITE_SUPABASE_ANON_KEY</b> in Bolt Hosting environment variables to save draws permanently.
            </span>
          </div>
        )}
        {children}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-700/60 bg-ink-900/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        <div className="flex items-stretch justify-around">
          {NAV.slice(0, 5).map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[10px] font-medium transition ${
                  isActive ? 'text-blue-400' : 'text-slate-500'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              <span>{label.split(' ')[0]}</span>
            </NavLink>
          ))}
          <button
            className="flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[10px] font-medium text-slate-500"
            onClick={() => setMenuOpen(true)}
          >
            <Menu className="h-4 w-4" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
