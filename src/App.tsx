import { BrowserRouter, Route, Routes } from 'react-router-dom';
import AppShell from '@/components/AppShell';
import Overview from '@/pages/Overview';
import LiveMonitor from '@/pages/LiveMonitor';
import HistoricalImport from '@/pages/HistoricalImport';
import HistoricalResults from '@/pages/HistoricalResults';
import ColourAnalysis from '@/pages/ColourAnalysis';
import RainbowDistribution from '@/pages/RainbowDistribution';
import StreakMonitor from '@/pages/StreakMonitor';
import SignalGeneration from '@/pages/SignalGeneration';
import SignalVerification from '@/pages/SignalVerification';
import StrategyPerformance from '@/pages/StrategyPerformance';
import DiscordSettings from '@/pages/DiscordSettings';
import SystemPage from '@/pages/SystemPage';

export default function App() {
  return (
    <BrowserRouter>
      <AppShell>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/live-monitor" element={<LiveMonitor />} />
          <Route path="/import" element={<HistoricalImport />} />
          <Route path="/results" element={<HistoricalResults />} />
          <Route path="/colour-analysis" element={<ColourAnalysis />} />
          <Route path="/distribution" element={<RainbowDistribution />} />
          <Route path="/streaks" element={<StreakMonitor />} />
          <Route path="/signals" element={<SignalGeneration />} />
          <Route path="/verification" element={<SignalVerification />} />
          <Route path="/strategies" element={<StrategyPerformance />} />
          <Route path="/discord" element={<DiscordSettings />} />
          <Route path="/system" element={<SystemPage />} />
          <Route path="*" element={<Overview />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
}
