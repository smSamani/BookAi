import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import type { BookingData, RepairEstimate, BookingConfirmation, RepairIssue, ServiceMethod } from '../types/booking';
import * as api from '../api/mockApi';
import { BookingSubmissionError, type BookingSubmissionFailureKind } from '../api/client';
import { bookingDraftSignature, createBookingIdempotencyKey } from '../api/idempotency';
export { deviceLabel } from '../api/client';

interface BookingContextProps {
  bookingData: BookingData;
  updateField: <K extends keyof BookingData>(key: K, value: BookingData[K]) => void;
  step: number | 'success';
  direction: 'forward' | 'backward';
  setStepWithTransition: (nextStep: number | 'success') => void;
  applyStep: (nextStep: number | 'success', dir: 'forward' | 'backward') => void;
  estimate: RepairEstimate;
  estimateStatus: 'idle' | 'loading' | 'ready' | 'error';
  estimateError: string;
  repairIssues: RepairIssue[];
  repairIssuesStatus: 'loading' | 'ready' | 'error';
  repairIssuesError: string;
  retryRepairIssues: () => void;
  isCheckingPostcode: boolean;
  checkPostcode: (code: string) => Promise<boolean>;
  checkCurrentLocation: (latitude: number, longitude: number) => Promise<boolean>;
  uploadPhoto: (file: File) => Promise<void>;
  removePhoto: (index: number) => void;
  resetBooking: () => void;
  errors: Record<string, string>;
  touched: Record<string, boolean>;
  handleFieldBlur: (field: string) => void;
  triggerSubmit: () => boolean;
  confirmation: BookingConfirmation | null;
  isSubmitting: boolean;
  submissionError: BookingSubmissionFailureKind | null;
}

const emptyEstimate: RepairEstimate = {
  minPrice: 0,
  maxPrice: 0,
  currency: 'TRY',
  timeEstimate: '0 Mins',
  estimatedMinutes: 0,
  partsAvailability: 'Unknown',
  assumptions: [],
  warnings: [],
  validUntil: null,
  manualAssessmentRequired: false,
};

const defaultBookingData: BookingData = {
  deviceType: 'smartphone',
  brand: 'Apple',
  model: 'iPhone 17 Pro',
  deviceId: 'apple-iphone-17-pro',
  customModel: '',
  issueIds: ['screen'],
  customDescription: '',
  hasVoiceNote: false,
  serviceMethod: 'pickup',
  postcode: '',
  postcodeChecked: false,
  postcodeValid: false,
  serviceAreaProvince: '',
  serviceAreaSupportedMethods: [],
  serviceAreaReason: '',
  serviceAreaMatchedBy: '',
  appointmentDate: '',
  appointmentTimeSlot: '',
  photos: [],
  customerName: '',
  customerPhone: '',
  customerEmail: ''
};

const BookingContext = createContext<BookingContextProps | undefined>(undefined);

export const BookingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [bookingData, setBookingData] = useState<BookingData>(defaultBookingData);
  const [step, setStep] = useState<number | 'success'>(1);
  const [direction, setDirection] = useState<'forward' | 'backward'>('forward');
  const [isCheckingPostcode, setIsCheckingPostcode] = useState(false);
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState<BookingSubmissionFailureKind | null>(null);
  const [estimate, setEstimate] = useState<RepairEstimate>(emptyEstimate);
  const [estimateStatus, setEstimateStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [estimateError, setEstimateError] = useState('');
  const [repairIssues, setRepairIssues] = useState<RepairIssue[]>([]);
  const [repairIssuesStatus, setRepairIssuesStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [repairIssuesError, setRepairIssuesError] = useState('');
  const [repairIssuesReload, setRepairIssuesReload] = useState(0);
  const estimateRequestId = useRef(0);
  const submissionRequestId = useRef(0);
  const submissionInFlight = useRef(false);
  const submissionIdempotencyKey = useRef<string | null>(null);
  const submissionDraftSignature = useRef<string | null>(null);
  const estimateBrand = bookingData.brand;
  const estimateCustomModel = bookingData.customModel;
  const estimateDeviceId = bookingData.deviceId;
  const estimateDeviceType = bookingData.deviceType;
  const estimateIssueIds = bookingData.issueIds;
  const estimateModel = bookingData.model;
  const estimateServiceMethod = bookingData.serviceMethod;

  useEffect(() => {
    let cancelled = false;
    setRepairIssuesStatus('loading');
    setRepairIssuesError('');
    setRepairIssues([]);
    api.getRepairIssues(bookingData.deviceType)
      .then((items) => {
        if (cancelled) return;
        setRepairIssues(items.filter((issue) => issue.active !== false));
        setRepairIssuesStatus('ready');
      })
      .catch((error) => {
        if (cancelled) return;
        setRepairIssues([]);
        setRepairIssuesStatus('error');
        setRepairIssuesError(error instanceof Error ? error.message : 'Repair options are unavailable.');
      });
    return () => {
      cancelled = true;
    };
  }, [bookingData.deviceType, repairIssuesReload]);

  // Apply a step change with the View Transitions animation. Does NOT touch
  // browser history — used by the hardware back button via popstate.
  const applyStep = (nextStep: number | 'success', dir: 'forward' | 'backward') => {
    setDirection(dir);
    // Feature detect view transitions
    // @ts-ignore
    if (document.startViewTransition) {
      // @ts-ignore
      document.startViewTransition({
        update: () => setStep(nextStep),
        types: [dir],
      });
    } else {
      setStep(nextStep);
    }
  };

  // Forward/user-initiated step change: animates AND records a history entry so
  // the Android/browser back button steps back through the wizard.
  const setStepWithTransition = (nextStep: number | 'success') => {
    let nextDir: 'forward' | 'backward' = 'forward';
    if (typeof step === 'number' && typeof nextStep === 'number') {
      nextDir = nextStep > step ? 'forward' : 'backward';
    } else if (nextStep === 'success') {
      nextDir = 'forward';
    } else if (step === 'success') {
      nextDir = 'backward';
    }

    applyStep(nextStep, nextDir);
    window.history.pushState({ loc: { view: 'booking', step: nextStep } }, '');
  };

  const updateField = useCallback(
    function updateBookingField<K extends keyof BookingData>(key: K, value: BookingData[K]) {
      setBookingData((prev) => {
        const next = { ...prev, [key]: value };
        if (
          submissionIdempotencyKey.current
          && bookingDraftSignature(prev) !== bookingDraftSignature(next)
        ) {
          submissionIdempotencyKey.current = null;
          submissionDraftSignature.current = null;
        }
        return next;
      });
    },
    [],
  );

  // The Core API owns pricing. Request ids keep a slow response from an older
  // selection from replacing the estimate for the current selection.
  useEffect(() => {
    const requestId = estimateRequestId.current + 1;
    estimateRequestId.current = requestId;

    if (estimateIssueIds.length === 0) {
      setEstimate(emptyEstimate);
      setEstimateStatus('error');
      setEstimateError('Select at least one repair issue to calculate an estimate.');
      return;
    }

    setEstimateStatus('loading');
    setEstimateError('');
    api.getAuthoritativeEstimate({
      brand: estimateBrand,
      customModel: estimateCustomModel,
      deviceId: estimateDeviceId,
      deviceType: estimateDeviceType,
      issueIds: estimateIssueIds,
      model: estimateModel,
      serviceMethod: estimateServiceMethod,
    })
      .then((nextEstimate) => {
        if (estimateRequestId.current !== requestId) return;
        setEstimate(nextEstimate);
        setEstimateStatus('ready');
      })
      .catch((error) => {
        if (estimateRequestId.current !== requestId) return;
        setEstimate(emptyEstimate);
        setEstimateStatus('error');
        setEstimateError(error instanceof Error ? error.message : 'Estimate unavailable. Try again.');
      });
  }, [
    estimateBrand,
    estimateCustomModel,
    estimateDeviceId,
    estimateDeviceType,
    estimateIssueIds,
    estimateModel,
    estimateServiceMethod,
  ]);

  // Check postcode serviceability via the API layer.
  const checkPostcode = async (code: string): Promise<boolean> => {
    if (!code || code.trim().length < 3) {
      updateField('postcodeChecked', true);
      updateField('postcodeValid', false);
      updateField('serviceAreaSupportedMethods', []);
      updateField('serviceAreaReason', 'Enter a Turkey postcode, province code, or service area name.');
      return false;
    }

    setIsCheckingPostcode(true);
    const result = await api.checkPostcode(code, bookingData.serviceMethod);
    setIsCheckingPostcode(false);

    setBookingData((prev) => {
      const next = {
        ...prev,
        postcode: result.postcode,
        postcodeChecked: true,
        postcodeValid: result.serviceable,
        serviceAreaProvince: result.province || '',
        serviceAreaSupportedMethods: (result.supportedMethods || []) as ServiceMethod[],
        serviceAreaReason: result.reason || '',
        serviceAreaMatchedBy: result.matchedBy || '',
      };
      if (submissionIdempotencyKey.current && bookingDraftSignature(prev) !== bookingDraftSignature(next)) {
        submissionIdempotencyKey.current = null;
        submissionDraftSignature.current = null;
      }
      return next;
    });

    return result.serviceable;
  };

  const checkCurrentLocation = async (latitude: number, longitude: number): Promise<boolean> => {
    setIsCheckingPostcode(true);
    const result = await api.checkLocation(latitude, longitude, bookingData.serviceMethod);
    setIsCheckingPostcode(false);

    setBookingData((prev) => {
      const next = {
        ...prev,
        postcode: result.postcode || result.province || prev.postcode,
        postcodeChecked: true,
        postcodeValid: result.serviceable,
        serviceAreaProvince: result.province || '',
        serviceAreaSupportedMethods: (result.supportedMethods || []) as ServiceMethod[],
        serviceAreaReason: result.reason || '',
        serviceAreaMatchedBy: result.matchedBy || 'browser_location',
      };
      if (submissionIdempotencyKey.current && bookingDraftSignature(prev) !== bookingDraftSignature(next)) {
        submissionIdempotencyKey.current = null;
        submissionDraftSignature.current = null;
      }
      return next;
    });

    return result.serviceable;
  };

  // Simulate file upload with FileReader
  const uploadPhoto = async (file: File): Promise<void> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const base64 = e.target?.result as string;
        if (base64) {
          setBookingData((prev) => {
            const next = { ...prev, photos: [...prev.photos, base64] };
            if (submissionIdempotencyKey.current && bookingDraftSignature(prev) !== bookingDraftSignature(next)) {
              submissionIdempotencyKey.current = null;
              submissionDraftSignature.current = null;
            }
            return next;
          });
          resolve();
        } else {
          reject(new Error('Failed to read image'));
        }
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  };

  const removePhoto = (index: number) => {
    setBookingData((prev) => {
      const next = { ...prev, photos: prev.photos.filter((_, i) => i !== index) };
      if (submissionIdempotencyKey.current && bookingDraftSignature(prev) !== bookingDraftSignature(next)) {
        submissionIdempotencyKey.current = null;
        submissionDraftSignature.current = null;
      }
      return next;
    });
  };

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const validateField = (field: string, value: string): string | undefined => {
    if (field === 'customerName') {
      if (!value.trim()) return 'Full name is required';
      if (value.trim().length < 2) return 'Name must be at least 2 characters';
    }
    if (field === 'customerPhone') {
      const cleanPhone = value.replace(/\D/g, '');
      if (!value.trim()) return 'Phone number is required';
      if (cleanPhone.length < 9) return 'Please enter a valid phone number';
    }
    if (field === 'customerEmail') {
      if (value.trim()) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(value.trim())) return 'Please enter a valid email address';
      }
    }
    return undefined;
  };

  const handleFieldBlur = (field: string) => {
    setTouched(prev => ({ ...prev, [field]: true }));
    // @ts-ignore
    const err = validateField(field, bookingData[field] || '');
    setErrors(prev => {
      const next = { ...prev };
      if (err) next[field] = err;
      else delete next[field];
      return next;
    });
  };

  const triggerSubmit = (): boolean => {
    if (submissionInFlight.current) return false;

    setTouched({
      customerName: true,
      customerPhone: true,
      customerEmail: true
    });
    
    const nameErr = validateField('customerName', bookingData.customerName);
    const phoneErr = validateField('customerPhone', bookingData.customerPhone);
    const emailErr = validateField('customerEmail', bookingData.customerEmail);
    
    const nextErrors: Record<string, string> = {};
    if (nameErr) nextErrors.customerName = nameErr;
    if (phoneErr) nextErrors.customerPhone = phoneErr;
    if (emailErr) nextErrors.customerEmail = emailErr;
    
    setErrors(nextErrors);
    
    const isValid = !nameErr && !phoneErr && !emailErr;
    if (isValid && estimateStatus !== 'ready') {
      setEstimateError(estimateError || 'Wait for the authoritative estimate before submitting.');
      return false;
    }
    if (isValid) {
      const currentDraftSignature = bookingDraftSignature(bookingData);
      let idempotencyKey = submissionIdempotencyKey.current;
      if (!idempotencyKey || submissionDraftSignature.current !== currentDraftSignature) {
        try {
          idempotencyKey = createBookingIdempotencyKey();
        } catch {
          setSubmissionError('unavailable');
          return false;
        }
        submissionIdempotencyKey.current = idempotencyKey;
        submissionDraftSignature.current = currentDraftSignature;
      }
      const requestId = submissionRequestId.current + 1;
      submissionRequestId.current = requestId;
      submissionInFlight.current = true;
      setSubmissionError(null);
      setConfirmation(null);
      setIsSubmitting(true);
      api.submitBooking(bookingData, idempotencyKey)
        .then((result) => {
          if (submissionRequestId.current !== requestId) return;
          if (!result.reference.trim()) {
            setSubmissionError('invalid_response');
            return;
          }
          submissionIdempotencyKey.current = null;
          submissionDraftSignature.current = null;
          setConfirmation(result);
          setStepWithTransition('success');
        })
        .catch((error) => {
          if (submissionRequestId.current !== requestId) return;
          setConfirmation(null);
          setSubmissionError(error instanceof BookingSubmissionError ? error.kind : 'unavailable');
        })
        .finally(() => {
          if (submissionRequestId.current !== requestId) return;
          submissionInFlight.current = false;
          setIsSubmitting(false);
        });
    } else {
      if (nameErr) document.getElementById('customerName')?.focus();
      else if (phoneErr) document.getElementById('customerPhone')?.focus();
      else if (emailErr) document.getElementById('customerEmail')?.focus();
    }
    return isValid;
  };

  const resetBooking = () => {
    submissionRequestId.current += 1;
    submissionInFlight.current = false;
    submissionIdempotencyKey.current = null;
    submissionDraftSignature.current = null;
    setErrors({});
    setTouched({});
    setConfirmation(null);
    setIsSubmitting(false);
    setSubmissionError(null);
    setBookingData({
      ...defaultBookingData,
      appointmentDate: '',
      appointmentTimeSlot: ''
    });
    applyStep(1, 'backward');
  };

  return (
    <BookingContext.Provider
      value={{
        bookingData,
        updateField,
        step,
        direction,
        setStepWithTransition,
        applyStep,
        estimate,
        estimateStatus,
        estimateError,
        repairIssues,
        repairIssuesStatus,
        repairIssuesError,
        retryRepairIssues: () => setRepairIssuesReload((value) => value + 1),
        isCheckingPostcode,
        checkPostcode,
        checkCurrentLocation,
        uploadPhoto,
        removePhoto,
        resetBooking,
        errors,
        touched,
        handleFieldBlur,
        triggerSubmit,
        confirmation,
        isSubmitting,
        submissionError,
      }}
    >
      {children}
    </BookingContext.Provider>
  );
};

export const useBooking = () => {
  const context = useContext(BookingContext);
  if (!context) {
    throw new Error('useBooking must be used within a BookingProvider');
  }
  return context;
};
