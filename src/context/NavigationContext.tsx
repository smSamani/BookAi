import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useBooking } from './BookingContext';

/**
 * NavigationContext — a tiny history-backed router.
 *
 * The whole app is a single-page shell with no URL routes, so pressing the
 * Android/browser Back button would otherwise exit the site immediately. This
 * provider records a `history` entry for every forward navigation (page changes
 * here, wizard steps in BookingContext) and listens for `popstate`, so Back
 * steps back through the app instead of leaving it.
 */
export type View = 'landing' | 'booking' | 'tracking' | 'dashboard';
export type DashboardTab = 'admin' | 'technician' | 'ai';

interface StoredLocation {
  view: View;
  step?: number | 'success';
  tab?: DashboardTab;
}

interface NavigationContextProps {
  view: View;
  /** Which tab the unified staff dashboard should show. */
  dashboardTab: DashboardTab;
  /** Switch the active dashboard tab without a full navigation. */
  setDashboardTab: (tab: DashboardTab) => void;
  /** Push a new location (forward navigation). Optionally deep-link a dashboard tab. */
  navigate: (view: View, opts?: { tab?: DashboardTab }) => void;
  /** Go back one entry (delegates to browser history). */
  back: () => void;
}

const NavigationContext = createContext<NavigationContextProps | undefined>(undefined);

export const NavigationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { step, applyStep } = useBooking();
  const [view, setView] = useState<View>('landing');
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('admin');

  // Keep the latest values in refs so the (once-only) popstate listener always
  // reads current state without needing to re-subscribe on every render.
  const viewRef = useRef<View>('landing');
  viewRef.current = view;
  const stepRef = useRef(step);
  stepRef.current = step;
  const applyStepRef = useRef(applyStep);
  applyStepRef.current = applyStep;

  // Seed the base history entry ONCE and subscribe to Back. Running this on
  // every render would clobber pushed entries, so deps are intentionally empty.
  useEffect(() => {
    window.history.replaceState({ loc: { view: 'landing' } as StoredLocation }, '');

    const onPopState = (e: PopStateEvent) => {
      const loc = (e.state?.loc ?? { view: 'landing' }) as StoredLocation;

      if (loc.view !== viewRef.current) setView(loc.view);
      if (loc.view === 'dashboard' && loc.tab) setDashboardTab(loc.tab);

      // Restore the wizard step when returning into the booking flow.
      if (loc.view === 'booking' && loc.step != null && loc.step !== stepRef.current) {
        const dir =
          typeof loc.step === 'number' && typeof stepRef.current === 'number'
            ? loc.step > stepRef.current
              ? 'forward'
              : 'backward'
            : 'backward';
        applyStepRef.current(loc.step, dir);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (nextView: View, opts?: { tab?: DashboardTab }) => {
    const tab = nextView === 'dashboard' ? opts?.tab ?? dashboardTab : undefined;
    if (tab) setDashboardTab(tab);
    const loc: StoredLocation = {
      view: nextView,
      step: nextView === 'booking' ? 1 : undefined,
      tab,
    };
    window.history.pushState({ loc }, '');
    setView(nextView);
  };

  const back = () => window.history.back();

  return (
    <NavigationContext.Provider value={{ view, dashboardTab, setDashboardTab, navigate, back }}>
      {children}
    </NavigationContext.Provider>
  );
};

export const useNavigation = () => {
  const ctx = useContext(NavigationContext);
  if (!ctx) throw new Error('useNavigation must be used within a NavigationProvider');
  return ctx;
};
