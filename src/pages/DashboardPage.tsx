import React, { useEffect, useMemo } from 'react';
import { ChevronLeft, LayoutDashboard, LogOut, Wrench, Bot } from 'lucide-react';
import { useNavigation, type DashboardTab } from '../context/NavigationContext';
import { useLocale } from '../context/LocaleContext';
import { AdminPanel } from '../components/dashboard/AdminPanel';
import { AiOperationsPanel } from '../components/dashboard/AiOperationsPanel';
import { TechnicianPanel } from '../components/dashboard/TechnicianPanel';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { useStaffAuth } from '../context/StaffAuthContext';
import { StaffLoginPage } from './StaffLoginPage';

const TABS: { id: DashboardTab; label: string; sub: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'admin', label: 'Admin', sub: 'Approvals & overview', icon: LayoutDashboard },
  { id: 'technician', label: 'Technician', sub: 'Repair queue', icon: Wrench },
  { id: 'ai', label: 'AI Operations', sub: 'Agent health & oversight', icon: Bot },
];

/**
 * DashboardPage — the single unified staff workspace. A left sidebar (desktop)
 * or a segmented top bar (mobile) switches between the Admin and Technician
 * tabs, replacing the two previously separate dashboard pages.
 */
export const DashboardPage: React.FC = () => {
  const { back, dashboardTab, setDashboardTab } = useNavigation();
  const { t } = useLocale();
  const { principal, loading, logout, hasPermission } = useStaffAuth();
  const canAdmin = hasPermission('settings.read');
  const canTechnician = hasPermission('booking.staff.list');
  const canAi = hasPermission('ai_operations.read');
  const tabs = useMemo(() => TABS.filter((tab) => tab.id === 'admin' ? canAdmin : tab.id === 'technician' ? canTechnician : canAi), [canAdmin, canTechnician, canAi]);

  useEffect(() => {
    if (tabs.length > 0 && !tabs.some((tab) => tab.id === dashboardTab)) setDashboardTab(tabs[0].id);
  }, [dashboardTab, setDashboardTab, tabs]);

  if (loading) return <div className="min-h-[100svh] flex items-center justify-center bg-surface-container-low text-on-surface-variant">Loading staff session...</div>;
  if (!principal) return <StaffLoginPage />;
  if (tabs.length === 0) return <div className="min-h-[100svh] flex items-center justify-center bg-surface-container-low"><div className="max-w-md px-6 text-center"><h1 className="text-xl font-bold">No staff workspace is assigned</h1><p className="mt-2 text-sm text-on-surface-variant">Ask an administrator for the permissions needed for this workspace.</p></div></div>;

  return (
    <div className="h-[100svh] w-full flex flex-col bg-surface-container-low text-on-background">
      {/* Shared header */}
      <header className="shrink-0 bg-surface border-b border-outline-variant">
        <div className="h-16 px-5 flex items-center gap-3">
          <button onClick={back} className="p-2 -ml-2 rounded-md hover:bg-surface-container-high text-on-surface transition-colors cursor-pointer" aria-label="Go back">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="w-8 h-8 rounded-md bg-secondary text-on-secondary flex items-center justify-center">
            <LayoutDashboard className="w-4 h-4" />
          </div>
          <h1 className="text-lg font-display font-bold">{t('staffDashboard')}</h1>
          <div className="ml-auto flex items-center gap-3">
            <LanguageSwitcher />
            <div className="text-xs font-mono text-on-surface-variant tracking-widest hidden md:block">{principal.displayName}</div>
            <button onClick={() => void logout()} className="p-2 rounded-md hover:bg-surface-container-high text-on-surface-variant transition-colors cursor-pointer" aria-label="Sign out" title="Sign out"><LogOut className="w-4 h-4" /></button>
          </div>
        </div>

        {/* Mobile segmented tabs */}
        <div className="md:hidden flex gap-2 px-4 pb-3">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = dashboardTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setDashboardTab(tab.id)}
                className={`flex-1 h-10 rounded-md text-sm font-semibold flex items-center justify-center gap-2 border transition-colors cursor-pointer ${
                  active ? 'bg-primary text-on-primary border-primary' : 'bg-surface text-on-surface-variant border-outline-variant'
                }`}
              >
                <Icon className="w-4 h-4" /> {tab.id === 'admin' ? t('admin') : tab.id === 'technician' ? t('technician') : tab.label}
              </button>
            );
          })}
        </div>
      </header>

      <div className="flex-1 min-h-0 flex">
        {/* Desktop sidebar */}
        <nav className="hidden md:flex w-64 shrink-0 flex-col gap-1 p-4 border-r border-outline-variant bg-surface">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = dashboardTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setDashboardTab(tab.id)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-left transition-colors cursor-pointer border ${
                  active
                    ? 'bg-primary/10 border-primary/30 text-primary-text'
                    : 'border-transparent text-on-surface-variant hover:bg-surface-container-high'
                }`}
              >
                <div className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 ${active ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant'}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-on-background">{tab.id === 'admin' ? t('admin') : tab.id === 'technician' ? t('technician') : tab.label}</div>
                  <div className="text-xs text-on-surface-variant truncate">{tab.sub}</div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Content */}
        <main className="flex-1 min-w-0 overflow-y-auto">
          <div className="max-w-6xl mx-auto px-5 py-6">
            {dashboardTab === 'admin' && canAdmin && <AdminPanel />}
            {dashboardTab === 'technician' && canTechnician && <TechnicianPanel />}
            {dashboardTab === 'ai' && canAi && <AiOperationsPanel />}
          </div>
        </main>
      </div>
    </div>
  );
};
