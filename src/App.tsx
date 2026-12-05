import React from 'react';
import './App.css';
import { BookingProvider, useBooking } from './context/BookingContext';
import { LocaleProvider, useLocale } from './context/LocaleContext';
import { NavigationProvider, useNavigation } from './context/NavigationContext';
import { StaffAuthProvider } from './context/StaffAuthContext';
import { ProgressBar } from './components/ProgressBar';
import { Step1DeviceIssue } from './components/Step1DeviceIssue';
import { Step2RepairDetails } from './components/Step2RepairDetails';
import { Step3ReviewSubmit } from './components/Step3ReviewSubmit';
import { SuccessScreen } from './components/SuccessScreen';
import { AlertCircle, ChevronLeft, ChevronRight, Home as HomeIcon, Loader2 } from 'lucide-react';
import { LandingPage } from './pages/LandingPage';
import { RepairTrackingPage } from './pages/RepairTrackingPage';
import { DashboardPage } from './pages/DashboardPage';
import { LanguageSwitcher } from './components/LanguageSwitcher';

const BookingFlowContent: React.FC = () => {
  const { step, setStepWithTransition, bookingData, triggerSubmit, isSubmitting, submissionError } = useBooking();
  const { t } = useLocale();
  const mainRef = React.useRef<HTMLElement>(null);

  // Auto-scroll to top when transitioning steps
  React.useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [step]);

  // Validate Step 2 postcode criteria before permitting transition
  const isPostcodeRequired = true;
  const isPostcodeValidToProceed = !isPostcodeRequired || (bookingData.postcodeChecked && bookingData.postcodeValid);
  const submissionMessage = submissionError === 'validation'
    ? t('bookingSubmitValidation')
    : submissionError === 'invalid_response'
      ? t('bookingSubmitInvalidResponse')
      : submissionError === 'uncertain'
        ? t('bookingSubmitUncertain')
      : t('bookingSubmitUnavailable');

  return (
    <div className="flex-1 flex flex-col bg-surface h-full overflow-hidden">
      {/* 3-Step Progress Indicator Header */}
      <ProgressBar />

      {/* Main Content Area (Scrolls independently of header and button bar) */}
      <main ref={mainRef} className="flex-1 overflow-y-auto no-scrollbar relative overflow-x-hidden">
        <div key={step} className="animate-step-enter h-full">
          {step === 1 && <Step1DeviceIssue />}
          {step === 2 && <Step2RepairDetails />}
          {step === 3 && <Step3ReviewSubmit />}
          {step === 'success' && <SuccessScreen />}
        </div>
      </main>

      {/* Sticky Bottom Actions Container */}
      {step !== 'success' && (
        <div className="p-4 bg-surface border-t border-outline-variant flex justify-center pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="w-full max-w-2xl flex flex-col gap-3">
            {submissionError && (
              <div role="alert" className="w-full flex items-start gap-2 border border-error/40 bg-error-container/30 px-3 py-3 text-sm text-error">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{submissionMessage}</span>
              </div>
            )}

            <div className="w-full flex gap-3">
            {step === 1 && (
              <button
                type="button"
                onClick={() => setStepWithTransition(2)}
                className="w-full h-14 bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed rounded-md font-semibold text-base flex items-center justify-center gap-2 group transition-colors cursor-pointer"
              >
                {t('continueServiceDetails')}
                <ChevronRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />
              </button>
            )}

            {step === 2 && (
              <>
                <button
                  type="button"
                  onClick={() => setStepWithTransition(1)}
                  className="w-14 h-14 flex-shrink-0 border border-outline-variant hover:border-primary hover:text-primary-text active:scale-95 bg-surface text-on-surface rounded-md transition-all cursor-pointer flex items-center justify-center"
                  aria-label="Go back to step 1"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  disabled={isSubmitting || (!isPostcodeValidToProceed && bookingData.brand !== 'Other')}
                  onClick={() => {
                    if (bookingData.brand === 'Other') {
                      triggerSubmit();
                    } else {
                      setStepWithTransition(3);
                    }
                  }}
                  className="flex-1 h-14 bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed rounded-md font-semibold text-base flex items-center justify-center gap-2 group transition-colors cursor-pointer disabled:bg-surface-container-high disabled:text-on-surface-variant"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      {t('bookingSubmitting')}
                    </>
                  ) : (
                    <>
                      {bookingData.brand === 'Other' && submissionError ? t('retryBooking') : bookingData.brand === 'Other' ? t('submitRequest') : t('reviewConfirm')}
                      <ChevronRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />
                    </>
                  )}
                </button>
              </>
            )}

            {step === 3 && (
              <>
                <button
                  type="button"
                  onClick={() => setStepWithTransition(2)}
                  className="w-14 h-14 flex-shrink-0 border border-outline-variant hover:border-primary hover:text-primary-text active:scale-95 bg-surface text-on-surface rounded-md transition-all cursor-pointer flex items-center justify-center"
                  aria-label="Go back to step 2"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={triggerSubmit}
                  className="flex-1 h-14 bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed rounded-md font-semibold text-base flex items-center justify-center gap-2 group transition-colors cursor-pointer disabled:bg-surface-container-high disabled:text-on-surface-variant"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      {t('bookingSubmitting')}
                    </>
                  ) : submissionError ? t('retryBooking') : t('confirmBooking')}
                </button>
              </>
            )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const BookingScreen: React.FC = () => {
  const { navigate } = useNavigation();
  const { resetBooking } = useBooking();
  const { t } = useLocale();

  // "Home" is an explicit escape to the landing page, not browser-style Back.
  const handleHome = () => {
    navigate('landing');
    resetBooking();
  };

  return (
    <div className="h-svh w-full bg-background flex flex-col items-center overflow-hidden technical-grid pt-0 md:pt-6 pb-0 md:pb-6 px-0 md:px-4">
      {/* Main App Container */}
      <div className="w-full h-full md:max-h-full flex flex-col md:max-w-4xl bg-surface md:border md:border-outline-variant md:rounded-xl md:shadow-lg overflow-hidden relative transition-all duration-300">
        {/* Header containing the Back Button */}
        <div className="w-full p-4 flex items-center border-b border-outline-variant bg-surface z-50">
          <button
            onClick={handleHome}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-transparent hover:bg-surface-container-high text-sm font-semibold leading-none text-on-surface cursor-pointer transition-colors"
          >
            <HomeIcon className="w-4 h-4 shrink-0" />
            <span className="leading-none">{t('home')}</span>
          </button>
          <div className="ml-auto flex items-center gap-3">
            <LanguageSwitcher />
            <div className="text-xs font-mono text-on-surface-variant tracking-widest hidden md:block">
              iFixNow · {t('booking')}
            </div>
          </div>
        </div>

        {/* Dynamic App Content */}
        <BookingFlowContent />
      </div>
    </div>
  );
};

const AppShell: React.FC = () => {
  const { view } = useNavigation();

  switch (view) {
    case 'booking':
      return <BookingScreen />;
    case 'tracking':
      return <RepairTrackingPage />;
    case 'dashboard':
      return <DashboardPage />;
    case 'landing':
    default:
      return <LandingPage />;
  }
};

function App() {
  return (
    <LocaleProvider>
      <BookingProvider>
        <NavigationProvider>
          <StaffAuthProvider>
            <AppShell />
          </StaffAuthProvider>
        </NavigationProvider>
      </BookingProvider>
    </LocaleProvider>
  );
}

export default App;
