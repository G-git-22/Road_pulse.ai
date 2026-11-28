import React, { useEffect } from 'react';
import { useAppStore } from './store/useAppStore';
import { LoginScreen } from './components/LoginScreen';
import { Layout } from './components/Layout';
import { CommandCentre } from './pages/CommandCentre';
import { DriverCockpit } from './pages/DriverCockpit';
import { LiveVehicles } from './pages/LiveVehicles';
import { DriverIntelligence } from './pages/DriverIntelligence';
import { RoadRiskMapPage } from './pages/RoadRiskMapPage';
import { CollectiveEpisodes } from './pages/CollectiveEpisodes';
import { RiskHorizonPage } from './pages/RiskHorizonPage';
import { SafetyRelayPage } from './pages/SafetyRelayPage';
import { ResponseMonitoring } from './pages/ResponseMonitoring';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ScenarioLab } from './pages/ScenarioLab';
import { ReportsPage } from './pages/ReportsPage';
import { UserManagement } from './pages/UserManagement';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  const { user, authChecked, activePage, restoreSession } = useAppStore();

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#090d14] text-slate-400 flex items-center justify-center text-xs font-mono">
        INITIALIZING ROADPULSE AI...
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const renderPage = () => {
    switch (activePage) {
      case 'command_centre':
        return <CommandCentre />;
      case 'driver_cockpit':
        return <DriverCockpit />;
      case 'live_vehicles':
        return <LiveVehicles />;
      case 'driver_intelligence':
        return <DriverIntelligence />;
      case 'road_risk_map':
        return <RoadRiskMapPage />;
      case 'collective_episodes':
        return <CollectiveEpisodes />;
      case 'risk_horizon':
        return <RiskHorizonPage />;
      case 'safety_relay':
        return <SafetyRelayPage />;
      case 'response_monitoring':
        return <ResponseMonitoring />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'scenario_lab':
        return <ScenarioLab />;
      case 'reports':
        return <ReportsPage />;
      case 'user_management':
        return <UserManagement />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <CommandCentre />;
    }
  };

  return <Layout>{renderPage()}</Layout>;
}

export default App;
