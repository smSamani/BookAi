import React from 'react';
import { useBooking } from '../context/BookingContext';
import { useLocale } from '../context/LocaleContext';
import { ChevronLeft, ShieldCheck, Check } from 'lucide-react';

export const ProgressBar: React.FC = () => {
  const { step, setStepWithTransition } = useBooking();
  const { t } = useLocale();

  if (step === 'success') return null;

  const steps = [
    { num: 1, label: t('deviceIssue') },
    { num: 2, label: t('serviceDetails') },
    { num: 3, label: t('confirm') },
  ];

  return (
    <header className="sticky top-0 z-30 bg-surface border-b border-outline-variant py-4 px-5">
      <div className="max-w-md mx-auto flex flex-col gap-3">
        {/* Brand + trust badge */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStepWithTransition((step as number) - 1)}
                className="p-1.5 -ml-1.5 rounded-md hover:bg-surface-container-high transition-colors text-on-surface cursor-pointer"
                aria-label="Go to previous step"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <span className="font-display font-bold text-xl tracking-tight text-on-background">
              iFix<span className="text-primary-text">Now</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-on-primary-container bg-primary-container rounded-full px-2.5 py-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="font-semibold">{t('warranty')}</span>
          </div>
        </div>

        {/* Progress indicator */}
        <div className="relative mt-4">
          <div className="absolute top-4 left-4 right-4 h-0.5">
            <div className="absolute inset-0 bg-outline-variant rounded-full" />
            <div
              className="absolute top-0 left-0 h-full bg-primary rounded-full transition-all duration-500 ease-out"
              style={{ width: `${(((step as number) - 1) / (steps.length - 1)) * 100}%` }}
            />
          </div>

          <div className="relative flex justify-between items-start">
            {steps.map((s) => {
              const isActive = step === s.num;
              const isCompleted = step > s.num;

              return (
                <button
                  key={s.num}
                  type="button"
                  disabled={step < s.num}
                  onClick={() => step > s.num && setStepWithTransition(s.num)}
                  className="flex flex-col items-center gap-2 group focus:outline-none cursor-pointer bg-surface disabled:cursor-default"
                >
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center border-2 font-display text-sm font-bold transition-all duration-300 ${
                      isCompleted
                        ? 'bg-primary border-primary text-on-primary'
                        : isActive
                          ? 'bg-primary-container border-primary text-primary-text'
                          : 'bg-surface border-outline-variant text-on-surface-variant'
                    }`}
                  >
                    {isCompleted ? <Check className="w-4 h-4 stroke-[3]" /> : s.num}
                  </div>
                  <span
                    className={`text-xs font-semibold transition-colors duration-300 ${
                      isActive ? 'text-on-background' : isCompleted ? 'text-on-surface-variant' : 'text-on-surface-variant/70'
                    }`}
                  >
                    {s.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </header>
  );
};
