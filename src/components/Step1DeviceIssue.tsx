import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { useBooking, deviceLabel } from '../context/BookingContext';
import { useLocale } from '../context/LocaleContext';
import type { Brand, DeviceType } from '../types/booking';
import {
  Smartphone, Tablet, Watch, Mic, Check, ChevronRight, X, Search, Loader2, Sparkles, AlertCircle, RefreshCw, RotateCcw, ArrowUp
} from 'lucide-react';
import * as Icons from 'lucide-react';
import { api, repairIssueText, type DeviceCatalogItem, type CatalogMetadata } from '../api/client';
import { GlowEffect, TextShimmer, TextMorph } from './VoiceAIEffects';

const VOICE_VISUALIZER_BARS = Array.from({ length: 12 }, (_, index) => ({
  id: index,
  height: 6 + ((index * 11) % 18),
  delay: index * 0.04,
}));

interface VoiceRecorderControlProps {
  isRecording: boolean;
  isProcessing: boolean;
  seconds: number;
  voiceLevel: number;
  onStart: () => void;
  onStop: () => void;
  formatTime: (seconds: number) => string;
  labels: {
    listening: string;
    clickToSpeak: string;
    understanding: string;
  };
}

const VoiceRecorderControl: React.FC<VoiceRecorderControlProps> = ({
  isRecording,
  isProcessing,
  seconds,
  voiceLevel,
  onStart,
  onStop,
  formatTime,
  labels,
}) => {
  const active = isRecording || isProcessing;

  return (
    <div
      role="button"
      tabIndex={active ? -1 : 0}
      aria-label={active ? labels.listening : labels.clickToSpeak}
      onClick={!active ? onStart : undefined}
      onKeyDown={(event) => {
        if (!active && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onStart();
        }
      }}
      className={`relative flex h-10 max-w-full shrink-0 select-none items-center overflow-hidden rounded-md border transition-[width,border-color,background-color] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        active
          ? 'w-[196px] border-primary/35 bg-primary-container/45'
          : 'w-10 cursor-pointer border-outline-variant bg-surface-container hover:border-primary/50 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface'
      }`}
    >
      <div
        className={`absolute inset-0 flex items-center justify-center transition-all duration-200 ${
          active ? 'scale-75 opacity-0' : 'scale-100 opacity-100'
        }`}
      >
        <Mic className="h-4 w-4 text-on-surface-variant transition-transform duration-300" strokeWidth={1.8} />
      </div>

      <div
        className={`absolute inset-y-0 left-0 flex w-[196px] items-center justify-between px-2.5 transition-opacity duration-200 ${
          active ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            if (isRecording) onStop();
          }}
          disabled={isProcessing}
          aria-label={isProcessing ? labels.understanding : labels.listening}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-primary text-on-primary shadow-sm transition-all duration-150 active:scale-90 disabled:cursor-wait disabled:bg-primary/70"
        >
          {isProcessing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <span className="h-2.5 w-2.5 rounded-[3px] bg-on-primary" />
          )}
        </button>

        <div className="flex h-4 flex-1 items-center justify-center gap-[3px] px-2">
          {VOICE_VISUALIZER_BARS.map((bar) => (
            <span
              key={bar.id}
              className={`w-[2.5px] origin-center rounded-full bg-primary transition-all duration-150 ${
                active ? 'animate-voice-recorder-bar' : ''
              }`}
              style={{
                height: active
                  ? `${isProcessing ? 6 + ((bar.id * 5) % 10) : Math.round(4 + bar.height * (0.4 + voiceLevel * 0.85))}px`
                  : 3,
                animationDelay: `${bar.delay}s`,
                animationDuration: `${0.56 + (bar.id % 4) * 0.08}s`,
                opacity: active ? 0.45 + voiceLevel * 0.5 : 0.28,
              }}
            />
          ))}
        </div>

        <div className="min-w-9 pr-0.5 text-right font-mono text-xs font-semibold tabular-nums text-on-surface-variant">
          {isProcessing ? '...' : formatTime(seconds)}
        </div>
      </div>
    </div>
  );
};

export const Step1DeviceIssue: React.FC = () => {
  const {
    bookingData,
    updateField,
    repairIssues,
    repairIssuesStatus,
    repairIssuesError,
    retryRepairIssues,
  } = useBooking();
  const { t, language } = useLocale();
  const [activeDrawer, setActiveDrawer] = useState<'deviceType' | 'brand' | 'model' | null>(null);
  
  const [isRecording, setIsRecording] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [isProcessingVoice, setIsProcessingVoice] = useState(false);
  // Which action is currently being processed — the mic pill should only show
  // its own busy/spinner animation for the 'voice' path, never for 'text'
  // (typed → Send), which instead only shows the shared content-box overlay.
  const [processingSource, setProcessingSource] = useState<'voice' | 'text' | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceFilled, setVoiceFilled] = useState(false);
  const [voiceLevel, setVoiceLevel] = useState(0);
  // Repair-type ids the AI picked from the spoken description, so the grid can
  // flag which tiles were auto-selected for the user.
  const [aiSuggestedIds, setAiSuggestedIds] = useState<string[]>([]);
  // Bumped whenever AI-written text lands in the description field, to replay
  // the one-shot highlight-flash animation on the textarea (see index.css).
  const [aiRevealPulse, setAiRevealPulse] = useState(0);
  // While non-null, a TextMorph cascade of this text overlays the textarea —
  // the same per-character reveal used for the "AI note generated" pill —
  // then hands off to the real, editable textarea underneath (already holding
  // the same value, so there's no jump when the overlay disappears).
  const [revealText, setRevealText] = useState<string | null>(null);
  const revealTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserFrameRef = useRef<number | null>(null);
  const speechDetectedRef = useRef(false);
  const speechFramesRef = useRef(0);
  const recordingStartedAtRef = useRef(0);
  const lastVoiceLevelAtRef = useRef(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [catalogItems, setCatalogItems] = useState<DeviceCatalogItem[]>([]);
  const [catalogMetadata, setCatalogMetadata] = useState<CatalogMetadata | null>(null);
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  const loadCatalog = useCallback(async () => {
    setCatalogStatus('loading');
    try {
      const response = await api.listDevices({ category: 'all', limit: '500' });
      if (!response.items.length) throw new Error('The catalog returned no active devices.');
      setCatalogItems(response.items.filter((item) => item.active !== false));
      setCatalogMetadata(response.metadata);
      setCatalogStatus('ready');
    } catch {
      setCatalogItems([]);
      setCatalogMetadata(null);
      setCatalogStatus('error');
      updateField('brand', 'Other');
      updateField('model', 'Other');
      updateField('deviceId', '');
    }
  }, [updateField]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    if (catalogStatus !== 'ready') return;
    const selected = catalogItems.find((item) => item.id === bookingData.deviceId)
      ?? catalogItems.find((item) =>
        item.brand === bookingData.brand
        && item.category === bookingData.deviceType
        && item.model === bookingData.model,
      );
    if (selected && bookingData.deviceId !== selected.id) {
      updateField('deviceId', selected.id);
    }
  }, [bookingData.brand, bookingData.deviceId, bookingData.deviceType, bookingData.model, catalogItems, catalogStatus, updateField]);

  const availableBrands = useMemo(() => {
    const backendBrands = catalogMetadata?.brands || catalogItems.map((item) => item.brand);
    return [...new Set([...backendBrands, 'Other'])].sort((a, b) => {
      if (a === 'Other') return 1;
      if (b === 'Other') return -1;
      return a.localeCompare(b);
    });
  }, [catalogItems, catalogMetadata]);

  const selectKnownDevice = (device: DeviceCatalogItem) => {
    updateField('brand', device.brand as Brand);
    updateField('deviceType', device.category as DeviceType);
    updateField('model', device.model);
    updateField('deviceId', device.id);
    updateField('customModel', '');
  };

  const selectCustomDevice = () => {
    updateField('brand', 'Other');
    updateField('model', 'Other');
    updateField('deviceId', '');
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (val.length > 0) {
      setIsSearching(true);
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
      searchTimeoutRef.current = setTimeout(() => {
        setIsSearching(false);
      }, 600); // Simulate network latency
    } else {
      setIsSearching(false);
    }
  };

  const searchResults = useMemo(() => {
    if (searchQuery.length < 2) return [];
    const query = searchQuery.toLowerCase();
    return catalogItems
      .filter((item) => item.active !== false)
      .filter((item) => `${item.brand} ${item.model}`.toLowerCase().includes(query))
      .slice(0, 5);
  }, [catalogItems, searchQuery]);

  const handleModelSelectFromSearch = (device: DeviceCatalogItem) => {
    selectKnownDevice(device);
    setSearchQuery('');
  };

  // Lock body scroll when modal is open
  useEffect(() => {
    if (activeDrawer) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [activeDrawer]);

  // Replay the highlight-flash animation on the description field whenever AI
  // just wrote into it (voice or typed → Send) — a native <textarea> can't
  // animate individual characters, so this flashes the field itself instead.
  useEffect(() => {
    if (aiRevealPulse === 0) return;
    const el = descriptionRef.current;
    if (!el) return;
    el.classList.remove('animate-ai-note-reveal');
    // Force reflow so re-adding the class restarts the animation even if it
    // fires twice in a row (e.g. voice note right after a typed submit).
    void el.offsetWidth;
    el.classList.add('animate-ai-note-reveal');
    const clear = () => el.classList.remove('animate-ai-note-reveal');
    el.addEventListener('animationend', clear, { once: true });
    return () => el.removeEventListener('animationend', clear);
  }, [aiRevealPulse]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (revealTimeoutRef.current) clearTimeout(revealTimeoutRef.current);
      stopSpeechDetection();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  // Dynamic Icon Renderer
  const renderIssueIcon = (iconName: string) => {
    // @ts-ignore
    const IconComponent = Icons[iconName] || Icons.Wrench;
    return <IconComponent className="w-5 h-5 transition-colors duration-300" />;
  };

  const handleDeviceTypeSelect = (type: DeviceType) => {
    const next = catalogItems.find((item) => item.brand === bookingData.brand && item.category === type)
      ?? catalogItems.find((item) => item.category === type);
    if (next) selectKnownDevice(next);
    else {
      updateField('deviceType', type);
      selectCustomDevice();
    }
    setActiveDrawer(null);
  };

  const handleBrandSelect = (brand: string) => {
    if (brand === 'Other') {
      selectCustomDevice();
      setActiveDrawer(null);
      return;
    }
    const next = catalogItems.find((item) => item.brand === brand && item.category === bookingData.deviceType)
      ?? catalogItems.find((item) => item.brand === brand);
    if (next) selectKnownDevice(next);
    setActiveDrawer(null);
  };

  const handleModelSelect = (model: string) => {
    if (model === 'Other') selectCustomDevice();
    else {
      const next = catalogItems.find((item) =>
        item.brand === bookingData.brand
        && item.category === bookingData.deviceType
        && item.model === model,
      );
      if (next) selectKnownDevice(next);
    }
    setActiveDrawer(null);
  };

  const handleIssueSelect = (issueId: string) => {
    const current = bookingData.issueIds || [];
    if (current.includes(issueId)) {
      updateField('issueIds', current.filter(id => id !== issueId));
    } else {
      updateField('issueIds', [...current, issueId]);
    }
  };

  // Real voice capture → Gemini. Records mic audio, sends it to the backend,
  // and writes the AI-generated repair description into the textarea.
  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        resolve(result.split(',')[1] || ''); // strip data: prefix
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });

  // Auto-select the repair types the AI detected from a description, and
  // remember them so the grid can flag which tiles the AI picked. Shared by
  // both the voice path and the "submit typed text for AI" path below.
  const applyDetectedIssues = (detected?: { id: string; name: string }[]) => {
    if (!detected?.length) {
      setAiSuggestedIds([]);
      return;
    }
    const current = bookingData.issueIds || [];
    const detectedIds = detected
      .map((i) => i.id)
      .filter((id) => repairIssues.some((ri) => ri.id === id));
    const additions = detectedIds.filter((id) => !current.includes(id));
    if (additions.length) updateField('issueIds', [...current, ...additions]);
    setAiSuggestedIds(detectedIds);
  };

  // Show the AI's final text as a TextMorph cascade (same per-character reveal
  // as the "AI note generated" pill) over the textarea, then hand off to the
  // real, already-populated, editable textarea once the cascade finishes.
  const startTextReveal = (finalText: string) => {
    if (revealTimeoutRef.current) clearTimeout(revealTimeoutRef.current);
    setRevealText(finalText);
    const duration = Math.min(1800, 500 + finalText.length * 14);
    revealTimeoutRef.current = setTimeout(() => setRevealText(null), duration);
  };

  const processRecording = async (blob: Blob, mimeType: string) => {
    setIsProcessingVoice(true);
    setProcessingSource('voice');
    setVoiceError(null);
    try {
      const audioBase64 = await blobToBase64(blob);
      const result = await api.summarizeVoice({ audioBase64, mimeType, language: language === 'tr' ? 'tr' : 'en' });
      if (result.status !== 'summarized' || !result.summary) {
        setVoiceError(result.warnings?.[0] || "Couldn't understand the audio. Please try again.");
        return;
      }
      // A voice note is additive: keep whatever description already exists.
      const existing = bookingData.customDescription.trim();
      const finalText = existing ? `${existing}\n${result.summary}` : result.summary;
      updateField('customDescription', finalText);
      updateField('hasVoiceNote', true);
      applyDetectedIssues(result.detectedIssues);
      setVoiceFilled(true);
      setAiRevealPulse((p) => p + 1);
      startTextReveal(finalText);
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Voice processing failed.');
    } finally {
      setIsProcessingVoice(false);
      setProcessingSource(null);
    }
  };

  // Real backend call for typed text: sends the raw description as a
  // transcript to the same Gemini-backed endpoint used by voice notes, and
  // replaces it with the AI-written technician note (the raw text IS the
  // source of the summary, so this replaces rather than appends). This never
  // touches the mic pill's own animation — only the shared processing overlay.
  const submitTypedDescription = async () => {
    const raw = bookingData.customDescription.trim();
    if (!raw || isProcessingVoice || isRecording) return;
    setIsProcessingVoice(true);
    setProcessingSource('text');
    setVoiceError(null);
    try {
      const result = await api.summarizeVoice({ transcript: raw, language: language === 'tr' ? 'tr' : 'en' });
      if (result.status !== 'summarized' || !result.summary) {
        setVoiceError(result.warnings?.[0] || "Couldn't process the description. Please try again.");
        return;
      }
      updateField('customDescription', result.summary);
      applyDetectedIssues(result.detectedIssues);
      setVoiceFilled(true);
      setAiRevealPulse((p) => p + 1);
      startTextReveal(result.summary);
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'AI processing failed.');
    } finally {
      setProcessingSource(null);
      setIsProcessingVoice(false);
    }
  };

  const stopSpeechDetection = () => {
    if (analyserFrameRef.current !== null) {
      cancelAnimationFrame(analyserFrameRef.current);
      analyserFrameRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => undefined);
      audioContextRef.current = null;
    }
    setVoiceLevel(0);
  };

  const startSpeechDetection = (stream: MediaStream) => {
    speechDetectedRef.current = false;
    speechFramesRef.current = 0;
    lastVoiceLevelAtRef.current = 0;
    setVoiceLevel(0);

    try {
      const AudioContextCtor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) {
        speechDetectedRef.current = true;
        setVoiceLevel(0.45);
        return;
      }

      const audioContext = new AudioContextCtor();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      audioContextRef.current = audioContext;

      const samples = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) {
          const centered = (sample - 128) / 128;
          sum += centered * centered;
        }
        const rms = Math.sqrt(sum / samples.length);
        const nextVoiceLevel = Math.min(1, Math.max(0, (rms - 0.008) * 18));
        const now = performance.now();
        if (now - lastVoiceLevelAtRef.current > 70) {
          lastVoiceLevelAtRef.current = now;
          setVoiceLevel(nextVoiceLevel);
        }

        if (rms > 0.022) {
          speechFramesRef.current += 1;
          if (speechFramesRef.current >= 5) {
            speechDetectedRef.current = true;
          }
        }

        analyserFrameRef.current = requestAnimationFrame(tick);
      };

      tick();
    } catch {
      // If the browser blocks audio analysis but recording still works, let the
      // server try to process it instead of treating every recording as silent.
      speechDetectedRef.current = true;
      setVoiceLevel(0.45);
    }
  };

  const startRecording = async () => {
    setVoiceError(null);
    setVoiceFilled(false);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceError('Recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      startSpeechDetection(stream);
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const type = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type });
        const durationMs = Date.now() - recordingStartedAtRef.current;
        const hasSpeech = speechDetectedRef.current;
        stopSpeechDetection();
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (durationMs < 700 || !hasSpeech) {
          setVoiceError(t('noSpeechDetected'));
          setVoiceSeconds(0);
          setVoiceLevel(0);
          audioChunksRef.current = [];
          return;
        }
        if (blob.size > 0) {
          processRecording(blob, type.split(';')[0]);
        } else {
          setVoiceError(t('noSpeechDetected'));
          setVoiceLevel(0);
        }
      };

      recorder.start();
      setIsRecording(true);
      setVoiceSeconds(0);
      recordingStartedAtRef.current = Date.now();
      timerRef.current = setInterval(() => setVoiceSeconds((prev) => prev + 1), 1000);
    } catch {
      stopSpeechDetection();
      setVoiceError('Microphone access was denied. Please allow mic access and try again.');
    }
  };

  const stopRecording = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setIsRecording(false);
    mediaRecorderRef.current?.stop();
  };

  // Resets the note view back to a blank, editable description — mirrors the
  // AI note being fully cleared, not just the feedback banner dismissed.
  const handleResetNote = () => {
    setVoiceFilled(false);
    setVoiceError(null);
    setVoiceSeconds(0);
    setAiSuggestedIds([]);
    updateField('hasVoiceNote', false);
    updateField('customDescription', '');
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const currentModels = catalogItems.filter((item) =>
    item.brand === bookingData.brand
    && item.category === bookingData.deviceType
    && item.active !== false,
  );
  const issueText = (issue: typeof repairIssues[number]) => repairIssueText(issue, language);

  return (
    <div className="flex-1 flex flex-col pb-6 relative">
      <div className="max-w-3xl mx-auto w-full px-4 pt-5 flex flex-col gap-5.5">
        {/* Global Search Bar */}
        <div className="flex flex-col gap-2 pb-2 relative z-20">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] text-primary uppercase font-mono tracking-widest">{t('deviceInformation')}</span>
            <div className="flex-1 h-[1px] bg-primary/20"></div>
            {isSearching && <span className="text-[10px] text-primary-text uppercase font-mono tracking-widest animate-pulse">{language === 'tr' ? 'TARANIYOR...' : 'SCANNING...'}</span>}
          </div>
          
          <div className="relative group">
            {/* Animated Laser Scanner Line */}
            <div className="absolute top-0 left-0 w-full h-[1px] bg-transparent group-focus-within:bg-primary/30 overflow-hidden z-10">
              <div className="w-1/3 h-full bg-primary absolute top-0 -left-[100%] group-focus-within:animate-[scan_2s_ease-in-out_infinite]"></div>
            </div>
            <div className="absolute bottom-0 left-0 w-full h-[1px] bg-transparent group-focus-within:bg-primary/30 overflow-hidden z-10">
              <div className="w-1/3 h-full bg-primary absolute top-0 left-[100%] group-focus-within:animate-[scan-reverse_2s_ease-in-out_infinite]"></div>
            </div>

            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none z-10">
              <Search className={`w-5 h-5 transition-colors ${isSearching ? 'text-primary-text' : 'text-outline group-focus-within:text-primary'}`} />
            </div>
            
            <input 
              type="text" 
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder={t('searchDeviceModel')}
              className="w-full bg-surface-container-lowest border border-outline/50 pl-10 pr-4 py-3.5 rounded-none font-mono text-sm text-on-background uppercase placeholder:text-outline focus:outline-none focus:border-primary focus:bg-primary/5 transition-all relative z-0 shadow-[inset_0_0_20px_rgba(0,0,0,0.02)]"
            />
            
            <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none z-10">
              {searchQuery.length > 0 ? (
                <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <span className="text-[10px] text-outline font-mono border border-outline/30 px-1.5 py-0.5">⌘K</span>
              )}
            </div>

            {/* Fake Search Results Dropdown */}
            {searchQuery.length > 0 && (
              <div className="absolute top-full left-0 w-full mt-1 bg-surface-container-lowest border border-primary/50 shadow-2xl z-50 flex flex-col font-mono text-xs">
                {isSearching ? (
                  <div className="p-4 text-outline flex items-center gap-2">
                    <Icons.Activity className="w-4 h-4 animate-pulse text-primary" />
                    <span>{t('queryingDatabase')}</span>
                  </div>
                ) : (
                  <>
                    <div className="p-2 border-b border-dashed border-outline/30 text-[9px] text-primary tracking-widest uppercase bg-primary/5">
                      {searchResults.length} {t('matchesFound')}
                    </div>
                    {searchResults.map((res, i) => (
                      <button 
                        key={i}
                        onClick={() => handleModelSelectFromSearch(res)}
                        className="p-3 text-left hover:bg-surface-variant flex flex-col justify-center border-b border-outline/20 group cursor-pointer relative"
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="text-on-background uppercase font-bold group-hover:text-primary text-sm">{deviceLabel(res.brand, res.model)}</span>
                          <ChevronRight className="w-3 h-3 text-outline group-hover:text-primary" />
                        </div>
                        <span className="text-[10px] text-outline uppercase font-mono mt-0.5">{res.category}</span>
                      </button>
                    ))}
                    {searchResults.length === 0 && (
                      <div className="p-4 text-outline flex items-center justify-center text-[10px] uppercase tracking-widest">
                        {t('noMatchesFound')}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 1. Hardware Selectors */}
        <div className="relative mt-2">
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] text-primary uppercase font-mono tracking-widest">{t('deviceInformation')}</span>
            <div className="flex-1 h-[1px] border-t border-dashed border-primary/20"></div>
          </div>
          
          <div className="grid grid-cols-2 gap-3">
            {/* Device Type Trigger */}
            <button
              type="button"
              onClick={() => setActiveDrawer('deviceType')}
              className="flex flex-col items-start p-3 bg-surface-container-lowest hover:bg-surface-variant border border-outline/40 hover:border-primary rounded-none transition-all cursor-pointer group relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-8 h-8 bg-primary/5 rounded-bl-full -z-10 group-hover:scale-150 transition-transform duration-300"></div>
              <div className="text-[9px] uppercase tracking-widest text-outline font-mono mb-2 flex items-center gap-1.5">
                {bookingData.deviceType === 'smartphone' && <Smartphone className="w-3.5 h-3.5 text-primary" />}
                {bookingData.deviceType === 'tablet' && <Tablet className="w-3.5 h-3.5 text-primary" />}
                {bookingData.deviceType === 'smartwatch' && <Watch className="w-3.5 h-3.5 text-primary" />}
                {t('deviceType')}
              </div>
              <span className="text-sm font-bold text-on-background uppercase font-display group-hover:text-primary transition-colors">{bookingData.deviceType}</span>
            </button>

            {/* Brand Trigger */}
            <button
              type="button"
              onClick={() => setActiveDrawer('brand')}
              className={`flex flex-col items-start p-3 bg-surface-container-lowest hover:bg-surface-variant border border-outline/40 hover:border-primary rounded-none transition-all cursor-pointer group relative overflow-hidden ${bookingData.brand === 'Other' ? 'col-span-1' : ''}`}
            >
              <div className="absolute top-0 right-0 w-8 h-8 bg-primary/5 rounded-bl-full -z-10 group-hover:scale-150 transition-transform duration-300"></div>
              <div className="text-[9px] uppercase tracking-widest text-outline font-mono mb-2 flex items-center gap-1.5">
                <Icons.Cpu className="w-3.5 h-3.5 text-primary" />
                {t('manufacturer')}
              </div>
              <span className="text-sm font-bold text-on-background uppercase font-display group-hover:text-primary transition-colors">{bookingData.brand}</span>
            </button>

            {/* Model Trigger */}
            {bookingData.brand !== 'Other' && (
              <button
                type="button"
                onClick={() => setActiveDrawer('model')}
                className="col-span-2 flex items-center justify-between p-4 bg-surface-container-lowest hover:bg-primary/5 border border-outline/40 hover:border-primary rounded-none transition-all cursor-pointer group relative overflow-hidden"
              >
                <div className="absolute left-0 top-0 h-full w-1 bg-transparent group-hover:bg-primary transition-colors duration-300"></div>
                <div className="flex flex-col items-start ml-2 relative z-10">
                  <div className="text-[9px] uppercase tracking-widest text-outline font-mono mb-1">{t('deviceModel')}</div>
                  <span className="text-base font-bold text-on-background uppercase font-display tracking-wide group-hover:text-primary transition-colors">{bookingData.model}</span>
                </div>
                <div className="p-2 border border-outline/30 group-hover:border-primary bg-surface group-hover:bg-primary text-outline group-hover:text-on-primary transition-all duration-300 relative z-10">
                  <ChevronRight className="w-4 h-4" />
                </div>
              </button>
            )}
          </div>
        </section>
        {catalogStatus !== 'ready' && (
          <div className="absolute inset-0 z-10 flex min-h-[190px] items-center justify-center border border-primary/30 bg-surface/95 p-6 text-center shadow-sm">
            <div className="flex max-w-sm flex-col items-center gap-3">
              {catalogStatus === 'loading' ? (
                <>
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  <p className="text-xs font-mono uppercase tracking-widest text-on-surface-variant">
                    {language === 'tr' ? 'Cihaz kataloğu yükleniyor...' : 'Loading device catalog...'}
                  </p>
                </>
              ) : (
                <>
                  <AlertCircle className="h-6 w-6 text-error" />
                  <p className="text-xs font-mono uppercase tracking-widest text-on-surface-variant">
                    {language === 'tr' ? 'Cihaz kataloğuna ulaşılamadı.' : 'The device catalog is unavailable.'}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button type="button" onClick={() => void loadCatalog()} className="border border-primary px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/10">
                      {language === 'tr' ? 'Tekrar dene' : 'Retry'}
                    </button>
                    <button type="button" onClick={selectCustomDevice} className="border border-outline-variant px-3 py-2 text-xs font-semibold text-on-surface hover:border-primary hover:text-primary">
                      {language === 'tr' ? 'Listede olmayan cihaz' : 'Use an unlisted device'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
        </div>

        {/* 2. Describe the issue — voice-and-text AI intake. Real Gemini call
            on both paths: recording stop sends audio, the send button sends
            typed text as a transcript — same backend endpoint either way. */}
        <section className="relative">
          <div
            className={`relative z-10 bg-surface border p-5 shadow-xs flex flex-col transition-colors duration-300 ${
              isProcessingVoice || isRecording ? 'border-primary' : 'border-outline-variant'
            }`}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-dashed border-outline-variant">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary" />
                <label htmlFor="issue-description" className="text-xs font-mono font-bold text-primary-text uppercase tracking-widest">
                  {t('describeIssue')}
                </label>
              </div>
              {voiceFilled && (
                <button
                  type="button"
                  onClick={handleResetNote}
                  className="flex items-center gap-1 text-xs font-semibold text-on-surface-variant hover:text-primary-text transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t('resetNote')}
                </button>
              )}
            </div>

            {/* Voice/text banner */}
            <div className="rounded-md border border-primary/15 bg-primary/5 p-3.5 flex items-center gap-3.5 mb-4">
              <div className="text-primary flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-semibold text-on-background">{t('describeByVoiceOrText')}</h4>
                <p className="text-[11px] text-on-surface-variant leading-snug mt-0.5">{t('voiceOrTextHelp')}</p>
              </div>
            </div>

            {/* Content: always an editable textarea — voice or "submit for AI"
                write into it, but never lock it, so the user can keep typing,
                extend it, or mix manual edits with another voice note. */}
            <div className="relative min-h-[140px] mb-3">
              {isProcessingVoice && (
                <div className="absolute inset-0 z-10">
                  {/* Glow is mounted only while processing, so its infinite
                      colorShift loop naturally starts/stops with the card. */}
                  <GlowEffect mode="colorShift" blur="strong" duration={3.5} />
                  <div className="relative z-10 w-full h-full flex flex-col items-center justify-center gap-3 text-center rounded-md border border-primary/25 bg-surface-container-low/95 p-6">
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{ repeat: Infinity, duration: 1.2, ease: 'linear' }}
                      className="text-primary"
                    >
                      <RefreshCw className="w-8 h-8" />
                    </motion.div>
                    <TextShimmer className="text-base font-semibold">{t('aiAnalyzingTitle')}</TextShimmer>
                    <p className="text-xs text-on-surface-variant">{t('aiAnalyzingSubtitle')}</p>
                  </div>
                </div>
              )}
              {revealText && !isProcessingVoice && (
                <div className="absolute inset-0 z-20 rounded-md border border-primary bg-surface p-3 text-sm text-on-background overflow-hidden">
                  <TextMorph>{revealText}</TextMorph>
                </div>
              )}
              <textarea
                ref={descriptionRef}
                id="issue-description"
                value={bookingData.customDescription}
                onChange={(e) => updateField('customDescription', e.target.value)}
                placeholder={t('typeIssuePlaceholder')}
                rows={3}
                disabled={isProcessingVoice}
                className="w-full h-full text-sm text-on-background placeholder:text-on-surface-variant bg-surface border border-outline-variant rounded-md p-3 focus:border-primary focus:ring-2 focus:ring-primary/30 outline-none transition-colors resize-none min-h-[140px] disabled:opacity-0"
              />
            </div>

            {voiceError && (
              <div className="flex items-start gap-2 text-xs text-error bg-error-container/60 px-3 py-2 mb-3">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{voiceError}</span>
              </div>
            )}

            {/* Bottom action row: status pill + mic control + send-to-AI */}
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-dashed border-outline-variant">
              <div className="min-w-0">
                {voiceFilled && !voiceError && !isProcessingVoice && (
                  <span className="inline-flex items-center gap-1.5 text-primary-text font-semibold text-xs bg-primary-container px-3 py-1 rounded-full border border-primary/20">
                    <Check className="w-3.5 h-3.5" />
                    <TextMorph>{t('aiNoteGenerated')}</TextMorph>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <VoiceRecorderControl
                  isRecording={isRecording}
                  isProcessing={processingSource === 'voice'}
                  seconds={voiceSeconds}
                  voiceLevel={voiceLevel}
                  onStart={startRecording}
                  onStop={stopRecording}
                  formatTime={formatTime}
                  labels={{
                    listening: t('listening'),
                    clickToSpeak: t('clickToSpeak'),
                    understanding: t('understanding'),
                  }}
                />

                <button
                  type="button"
                  onClick={submitTypedDescription}
                  disabled={!bookingData.customDescription.trim() || isProcessingVoice || isRecording}
                  title={t('submitForAi')}
                  aria-label={t('submitForAi')}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed bg-primary text-on-primary hover:bg-primary-hover disabled:bg-surface-container-high disabled:text-on-surface-variant"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Issue Selection Grid */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <label className="text-[10px] font-display font-bold text-primary uppercase tracking-widest">
              {t('selectRepairType')}
            </label>
            <div className="flex-1 border-t border-dashed border-outline/30"></div>
          </div>
          {repairIssuesStatus === 'loading' && (
            <div className="flex items-center gap-2 border border-outline/30 bg-surface-container-lowest px-4 py-4 text-xs text-on-surface-variant" role="status">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              {language === 'tr' ? 'Onarım seçenekleri yükleniyor...' : 'Loading repair options...'}
            </div>
          )}
          {repairIssuesStatus === 'error' && (
            <div className="flex flex-wrap items-center justify-between gap-3 border border-error/30 bg-error/5 px-4 py-4 text-xs text-error" role="alert">
              <span>{repairIssuesError || (language === 'tr' ? 'Onarım seçenekleri kullanılamıyor.' : 'Repair options are unavailable.')}</span>
              <button type="button" onClick={retryRepairIssues} className="inline-flex items-center gap-2 border border-error/40 px-3 py-2 font-semibold text-error hover:bg-error/10">
                <RefreshCw className="h-3.5 w-3.5" />
                {language === 'tr' ? 'Tekrar dene' : 'Retry'}
              </button>
            </div>
          )}
          {repairIssuesStatus === 'ready' && repairIssues.length === 0 && (
            <div className="border border-outline/30 bg-surface-container-lowest px-4 py-4 text-xs text-on-surface-variant" role="status">
              {language === 'tr' ? 'Bu cihaz türü için aktif onarım seçeneği yok.' : 'No active repair options are available for this device type.'}
            </div>
          )}
          {repairIssuesStatus === 'ready' && repairIssues.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {repairIssues.map((issue) => {
              const isSelected = bookingData.issueIds?.includes(issue.id);
              const isAiPicked = isSelected && aiSuggestedIds.includes(issue.id);
              const isOther = issue.custom || issue.id === 'diagnostics';
              const translated = issueText(issue);
              return (
                <button
                  key={issue.id}
                  type="button"
                  onClick={() => handleIssueSelect(issue.id)}
                  className={`flex ${isOther ? 'col-span-2 min-h-[104px]' : 'min-h-[132px]'} flex-col items-start p-4 rounded-none border text-left transition-all duration-300 relative group cursor-pointer ${
                    isSelected
                      ? 'border-primary bg-primary/5 text-on-background'
                      : 'border-outline/40 bg-surface-container-lowest text-on-surface-variant hover:border-primary'
                  }`}
                >
                  {isAiPicked && (
                    <span className="absolute top-2 right-2 flex items-center gap-1 text-[8px] font-mono uppercase tracking-widest text-primary bg-primary/10 border border-primary/30 px-1.5 py-0.5 rounded-full">
                      <Sparkles className="w-2.5 h-2.5" /> AI
                    </span>
                  )}
                  <div className={`p-2 rounded-none mb-4 transition-colors duration-300 border ${
                    isSelected ? 'bg-primary text-on-primary border-primary' : 'bg-surface text-primary border-outline/40 group-hover:border-primary'
                  }`}>
                    {renderIssueIcon(issue.iconName)}
                  </div>
                  <h3 className="font-display font-bold text-xs uppercase tracking-wide leading-tight mb-2">{translated.name}</h3>
                  <p className="text-[11px] font-medium text-on-surface-variant leading-[1.55] line-clamp-3 antialiased">
                    {translated.description}
                  </p>

                  {isSelected && !isAiPicked && (
                    <div className="absolute top-0 right-0 w-3 h-3 border-l border-b border-primary bg-primary flex items-center justify-center">
                    </div>
                  )}
                </button>
              );
            })}
          </div>
          )}
        </section>
      </div>



      {/* Centered Modal Overlay for Selectors (Portaled to root) */}
      {activeDrawer && createPortal(
        <div className="fixed inset-0 z-[99999] flex flex-col justify-end sm:justify-center items-center sm:p-4 animate-fade-in">
          <div
            onClick={() => setActiveDrawer(null)}
            className="absolute inset-0 bg-background/90 backdrop-blur-md transition-opacity duration-300"
          />
          
          <div className="relative w-full max-w-md max-h-[85vh] bg-surface border border-outline/20 sm:border-primary/40 shadow-2xl flex flex-col z-10 rounded-t-none sm:rounded-none animate-slide-up-fade">
            
            {/* Modal Header */}
            <div className="flex justify-between items-center px-6 py-5 border-b border-outline/10 bg-surface sticky top-0 z-20">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-primary/10 text-primary rounded-none">
                  <Icons.Terminal className="w-4 h-4" />
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-mono text-outline uppercase tracking-widest">{t('selectParameter')}</span>
                  <h3 className="text-sm font-display font-bold text-on-background uppercase tracking-widest leading-none mt-1">
                    {activeDrawer === 'deviceType' && t('deviceType')}
                    {activeDrawer === 'brand' && t('manufacturer')}
                    {activeDrawer === 'model' && bookingData.brand}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                className="p-2 text-outline hover:text-error hover:bg-error/10 transition-colors"
                aria-label={t('close')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex flex-col no-scrollbar bg-surface pb-[env(safe-area-inset-bottom)]">
              
              {/* Device Type List */}
              {activeDrawer === 'deviceType' && [
                { id: 'smartphone', label: 'Smartphone', sub: 'iPhone, Galaxy, Pixel', icon: Smartphone },
                { id: 'tablet', label: 'Tablet', sub: 'iPad, Galaxy Tab, Lenovo', icon: Tablet },
                { id: 'smartwatch', label: 'Smartwatch', sub: 'Apple Watch, Galaxy Watch', icon: Watch }
              ].map((device) => {
                const Icon = device.icon;
                const isSelected = bookingData.deviceType === device.id;
                return (
                  <button
                    key={device.id}
                    type="button"
                    onClick={() => handleDeviceTypeSelect(device.id as any)}
                    className={`group flex items-center justify-between px-6 py-4 transition-all duration-200 cursor-pointer text-left border-b border-outline/10 last:border-b-0 ${
                      isSelected 
                        ? 'bg-primary text-on-primary' 
                        : 'bg-surface text-on-surface hover:bg-surface-variant'
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <div className={`p-2 transition-colors duration-200 ${isSelected ? 'text-on-primary' : 'text-primary'}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col">
                        <span className={`text-sm font-mono tracking-wide ${isSelected ? 'font-bold' : ''}`}>{device.label}</span>
                        <span className={`text-[10px] font-mono mt-0.5 ${isSelected ? 'text-on-primary/80' : 'text-outline'}`}>{device.sub}</span>
                      </div>
                    </div>
                    {isSelected && <Check className="w-5 h-5 animate-zoom-in-fade" />}
                  </button>
                );
              })}

              {/* Brand List */}
              {activeDrawer === 'brand' && availableBrands.map((b) => {
                const isSelected = bookingData.brand === b;
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => handleBrandSelect(b)}
                    className={`group flex items-center justify-between px-6 py-4 transition-all duration-200 cursor-pointer text-left border-b border-outline/10 last:border-b-0 ${
                      isSelected 
                        ? 'bg-primary text-on-primary' 
                        : 'bg-surface text-on-surface hover:bg-surface-variant'
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <div className={`w-8 h-8 flex items-center justify-center font-display font-bold text-lg transition-colors duration-200 ${isSelected ? 'text-on-primary' : 'text-primary bg-primary/5'}`}>
                        {b.charAt(0)}
                      </div>
                      <span className={`text-sm font-mono tracking-wide ${isSelected ? 'font-bold' : ''}`}>{b}</span>
                    </div>
                    {isSelected && <Check className="w-5 h-5 animate-zoom-in-fade" />}
                  </button>
                );
              })}

              {/* Model List */}
              {activeDrawer === 'model' && [...currentModels, null].map((device) => {
                const model = device?.model || 'Other';
                const isSelected = bookingData.model === model;
                return (
                  <button
                    key={device?.id || 'custom-device'}
                    type="button"
                    onClick={() => handleModelSelect(model)}
                    className={`group flex items-center justify-between px-6 py-4 transition-all duration-200 cursor-pointer text-left border-b border-outline/10 last:border-b-0 ${
                      isSelected 
                        ? 'bg-primary text-on-primary' 
                        : 'bg-surface text-on-surface hover:bg-surface-variant'
                    }`}
                  >
                    <span className={`text-sm font-mono tracking-wide ${isSelected ? 'font-bold' : ''}`}>
                      {device ? device.model : 'OTHER_UNLISTED'}
                    </span>
                    {isSelected && <Check className="w-5 h-5 animate-zoom-in-fade" />}
                  </button>
                );
              })}

            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
