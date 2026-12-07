import React, { useEffect, useRef } from 'react';
import { ChevronRight, CheckCircle, Wrench, Smartphone, Calculator, CalendarCheck, PackageSearch, LayoutDashboard, Brain, Search, Database, ShieldCheck, Network, History } from 'lucide-react';
import { XRayPhone } from '../components/XRayPhone';
import { useNavigation } from '../context/NavigationContext';
import { useBooking } from '../context/BookingContext';
import { useLocale, type AppLanguage } from '../context/LocaleContext';

const LandingLanguageToggle: React.FC<{
  language: AppLanguage;
  setLanguage: (language: AppLanguage) => void;
  label: string;
}> = ({ language, setLanguage, label }) => {
  const choices: Array<{ id: AppLanguage; label: string }> = [
    { id: 'en', label: 'EN' },
    { id: 'tr', label: 'TR' },
  ];

  return (
    <div
      className="group relative inline-grid h-10 w-[88px] shrink-0 grid-cols-2 items-center rounded-full border border-outline-variant bg-surface/95 p-1 shadow-[0_8px_22px_rgba(15,23,42,0.08)] backdrop-blur transition-all duration-300 hover:border-primary/60 hover:shadow-[0_12px_28px_rgba(15,23,42,0.12)]"
      aria-label={label}
      role="group"
    >
      <span
        className={`absolute left-1 top-1 h-8 w-10 rounded-full bg-primary shadow-[0_8px_18px_rgba(2,166,95,0.26)] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          language === 'tr' ? 'translate-x-10' : 'translate-x-0'
        }`}
        aria-hidden="true"
      />
      {choices.map((choice) => {
        const isActive = language === choice.id;
        return (
          <button
            key={choice.id}
            type="button"
            onClick={() => setLanguage(choice.id)}
            aria-pressed={isActive}
            className={`relative z-20 flex h-8 w-10 items-center justify-center rounded-full text-xs font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
              isActive ? 'text-on-primary' : 'text-on-surface-variant hover:text-on-background'
            }`}
          >
            <span key={`${choice.id}-${isActive}`} className={isActive ? 'animate-language-toggle-label' : undefined}>
              {choice.label}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export const LandingPage: React.FC = () => {
  const { navigate } = useNavigation();
  const { resetBooking } = useBooking();
  const { language, setLanguage, t } = useLocale();
  const observerRef = useRef<IntersectionObserver | null>(null);

  const startBooking = () => {
    resetBooking();
    navigate('booking');
  };

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('reveal-active');
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.05,
        rootMargin: '0px 0px -40px 0px',
      }
    );

    observerRef.current = observer;

    const revealElements = document.querySelectorAll('.scroll-reveal');
    revealElements.forEach((el) => observer.observe(el));

    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
    };
  }, []);

  return (
    <div className="h-[100svh] overflow-y-auto w-full bg-background text-on-background font-sans technical-grid flex flex-col items-center pb-24 md:pb-0 relative">

      {/* Header Container */}
      <div className="w-full max-w-7xl px-6 pt-12 pb-8 border-b border-outline-variant">
        {/* Top bar: brand + track */}
        <div className="mb-10 flex flex-wrap items-center justify-between gap-3">
          <span className="shrink-0 font-display font-bold text-xl tracking-tight text-on-background">
            Book<span className="text-primary-text">Ai</span>
          </span>
          <div className="flex min-w-0 shrink-0 items-center gap-2">
            <LandingLanguageToggle language={language} setLanguage={setLanguage} label={t('languageLabel')} />
            <button
              onClick={() => navigate('tracking')}
              className="group inline-flex h-10 min-w-max shrink-0 items-center justify-center gap-2 rounded-full border border-outline-variant bg-surface/95 px-3 text-sm font-semibold whitespace-nowrap text-on-surface shadow-[0_8px_22px_rgba(15,23,42,0.07)] transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/70 hover:text-primary-text hover:shadow-[0_12px_28px_rgba(15,23,42,0.11)] active:translate-y-0 active:scale-[0.98] cursor-pointer sm:px-4"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-container text-primary-text transition-transform duration-300 group-hover:scale-105">
                <PackageSearch className="h-3.5 w-3.5 shrink-0" />
              </span>
              <span key={`track-${language}`} className="animate-language-text-swap">
                {t('trackRepair')}
              </span>
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row justify-between items-center gap-12 mb-8">

          {/* Left Text Column */}
          <div className="flex-1 w-full flex flex-col md:pr-8 scroll-reveal opacity-0 translate-y-8 transition-all duration-700 ease-out [&.reveal-active]:opacity-100 [&.reveal-active]:translate-y-0">
            <div key={`hero-copy-${language}`} className="animate-language-text-swap">
              <div className="text-xs font-mono text-primary-text tracking-[0.15em] mb-3 uppercase">[ DOC_ID: LP-001 ]</div>
              <h1 className="text-4xl md:text-5xl lg:text-6xl font-display font-bold text-on-background mb-4 leading-[1.05]">
                {language === 'tr' ? 'Hızlı ve güvenilir cihaz onarımı.' : 'Fast, reliable mobile repair.'}<br />
                <span className="text-primary-text">{language === 'tr' ? 'Dakikalar içinde online randevu al.' : 'Book online in minutes.'}</span>
              </h1>
              <p className="text-on-surface-variant max-w-xl text-base md:text-lg mb-8 leading-relaxed">
                {language === 'tr'
                  ? 'Cihazını seç, arızayı anlat, anında tahmini fiyatı gör ve sana uygun servis yöntemini planla.'
                  : 'Select your device, describe the issue, get an instant repair estimate, and schedule the service method that works best for you.'}
              </p>
            </div>

            <div className="flex flex-col gap-3 w-full max-w-md">
              {/* Primary Action - Desktop Only */}
              <button
                onClick={startBooking}
                className="w-full h-14 px-6 bg-primary text-on-primary rounded-md font-semibold text-base hover:bg-primary-hover active:bg-primary-pressed transition-colors hidden md:flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                <span key={`cta-${language}`} className="animate-language-text-swap">{t('checkRepairPrice')}</span>
                <ChevronRight className="w-5 h-5" />
              </button>

              {/* Demo-safe contact notice: never links to a live customer or operator. */}
              <div className="flex items-center gap-2 text-sm text-on-surface-variant">
                <span>{language === 'tr'
                  ? 'Telegram desteği demo ortamında kapalıdır.'
                  : 'Telegram support is disabled in this demo.'}</span>
              </div>
            </div>
          </div>

          {/* Right Visual Column (X-Ray Blueprint) */}
          <div className="flex-1 w-full flex justify-center p-2 md:p-4 relative overflow-hidden scroll-reveal opacity-0 scale-95 transition-all duration-1000 ease-out delay-[200ms] [&.reveal-active]:opacity-100 [&.reveal-active]:scale-100">
            <div className="absolute top-2 left-3 text-[10px] font-mono text-on-surface-variant tracking-widest z-20">[ FIG. X-RAY SCANNER ]</div>
            <div className="w-full h-full min-h-[360px] md:min-h-[500px] flex items-center justify-center relative z-10">
              <XRayPhone />
            </div>
          </div>

        </div>

      </div>

      {/* Main Content Area */}
      <div className="w-full max-w-7xl px-6 py-12 flex flex-col gap-16">

        {/* Order Process Section */}
        <section className="scroll-reveal opacity-0 translate-y-8 transition-all duration-700 ease-out [&.reveal-active]:opacity-100 [&.reveal-active]:translate-y-0">
          <div className="flex items-center gap-4 mb-8">
            <h2 className="text-2xl md:text-3xl font-display font-bold">{t('howItWorks')}</h2>
            <div className="flex-1 h-px border-t border-dashed border-outline-variant"></div>
            <div className="text-xs font-mono text-on-surface-variant uppercase tracking-widest">[ FIG. 1 ]</div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {[
              { icon: Smartphone, title: t('chooseDevice'), desc: language === 'tr' ? 'Telefon modelini ve yaşadığın arızayı seç.' : "Select your phone model and the issue you're experiencing.", delay: "delay-0" },
              { icon: Calculator, title: t('reviewEstimate'), desc: language === 'tr' ? 'Tahmini fiyatı, süreyi ve parça durumunu gör.' : 'See the estimated repair cost, repair time, and parts availability.', delay: "delay-[100ms]" },
              { icon: Wrench, title: t('chooseService'), desc: language === 'tr' ? 'Teknisyen ziyareti, teslim alma, mağaza teslimi veya kargo onarımını seç.' : 'Select technician visit, collection, drop-off, or postal repair.', delay: "delay-[200ms]" },
              { icon: CalendarCheck, title: t('confirmedBookingStep'), desc: language === 'tr' ? 'Bilgilerini gönder ve takip referansını hemen al.' : 'Submit your details and receive your repair reference instantly.', delay: "delay-[300ms]" }
            ].map((step, idx) => (
              <div
                key={idx}
                className={`scroll-reveal opacity-0 translate-y-8 transition-all duration-700 ease-out ${step.delay} [&.reveal-active]:opacity-100 [&.reveal-active]:translate-y-0 border border-outline-variant rounded-lg bg-surface p-5 relative group hover:border-primary hover:shadow-sm transition-all`}
              >
                <div className="w-10 h-10 rounded-md bg-primary-container text-primary-text flex items-center justify-center mb-4">
                  <step.icon className="w-5 h-5" />
                </div>
                <div className="text-xs font-mono text-on-surface-variant mb-1">STEP {idx + 1}</div>
                <h3 className="font-display font-bold text-lg mb-1.5">{step.title}</h3>
                <p className="text-sm text-on-surface-variant leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Trust Section */}
        <section className="scroll-reveal opacity-0 translate-y-8 transition-all duration-700 ease-out [&.reveal-active]:opacity-100 [&.reveal-active]:translate-y-0">
          <div className="flex items-center gap-4 mb-8">
            <h2 className="text-2xl md:text-3xl font-display font-bold">{language === 'tr' ? 'Müşteriler neden bize güveniyor' : 'Why customers trust us'}</h2>
            <div className="flex-1 h-px border-t border-dashed border-outline-variant"></div>
            <div className="text-xs font-mono text-on-surface-variant uppercase tracking-widest">[ MOD_002 ]</div>
          </div>

          <div className="border border-outline-variant rounded-xl bg-surface p-8 md:p-12 shadow-xs flex flex-col md:flex-row gap-8 items-start">
            <div className="flex-1">
              <p className="text-base text-on-surface-variant mb-6 leading-relaxed">
                {language === 'tr'
                  ? 'Her onarım talebi işe başlamadan önce incelenir. Net tahmini fiyat, beklenen süre, servis seçenekleri ve şeffaf takip için özel referans alırsın.'
                  : "Every repair request is reviewed before work begins. You'll receive a clear estimate, expected repair time, available service options, and a unique tracking reference for complete transparency."}
              </p>
              <ul className="space-y-3 text-sm text-on-background">
                {[
                  language === 'tr' ? 'Şeffaf onarım fiyatları' : 'Transparent repair pricing',
                  language === 'tr' ? 'Fotoğraf ve sesli arıza bildirimi' : 'Photo & voice issue reporting',
                  language === 'tr' ? 'Birden fazla onarım seçeneği' : 'Multiple repair options',
                  language === 'tr' ? 'Canlı randevu onayı' : 'Live booking confirmation',
                  language === 'tr' ? '90 gün garanti' : '90-day warranty',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-3">
                    <CheckCircle className="w-4 h-4 text-primary shrink-0" /> {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="w-full md:w-1/3 bg-primary-container border border-outline-variant rounded-lg p-6 flex flex-col justify-center items-center text-center">
              <div className="w-14 h-14 rounded-full bg-primary text-on-primary flex items-center justify-center mb-4">
                <CheckCircle className="w-7 h-7" />
              </div>
              <div className="font-display font-bold text-lg mb-1">{language === 'tr' ? 'Güvenilir onarım, tam şeffaflık' : 'Reliable repairs, complete transparency'}</div>
              <div className="text-sm text-on-surface-variant">{language === 'tr' ? 'Randevudan cihaz teslimine kadar her adım takip edilir.' : 'From booking to device return, every step is tracked.'}</div>
            </div>
          </div>
        </section>

        {/* BookAi intelligence: capability claims describe the isolated reference implementation. */}
        <section className="scroll-reveal opacity-0 translate-y-8 transition-all duration-700 ease-out [&.reveal-active]:opacity-100 [&.reveal-active]:translate-y-0">
          <div className="flex flex-wrap items-center gap-4 mb-6">
            <h2 className="text-2xl md:text-3xl font-display font-bold">{language === 'tr' ? 'Konuşmaları hatırlayan akıllı asistan' : 'An assistant with conversation memory'}</h2>
            <div className="flex-1 h-px border-t border-dashed border-outline-variant"></div>
            <span className="text-xs font-mono text-primary-text uppercase tracking-widest">[ MEMORY ENGINE ]</span>
          </div>
          <div className="rounded-xl bg-[#10283a] text-white border border-[#285064] p-6 md:p-10 shadow-xl">
            <div className="flex flex-col md:flex-row gap-5 items-start mb-8">
              <div className="rounded-xl bg-[#52e0c2]/15 text-[#65f2d3] p-3"><Brain className="w-8 h-8"/></div>
              <div>
                <p className="text-[#86e6d6] text-xs font-mono uppercase tracking-widest mb-2">BookAi · Governed Agent Memory</p>
                <h3 className="text-xl md:text-2xl font-display font-bold">{language === 'tr' ? 'Her müşteriye özel, ilgili ve kontrollü bağlam.' : 'Relevant, private, customer-specific context.'}</h3>
                <p className="text-slate-300 mt-3 text-sm leading-relaxed">{language === 'tr' ? 'Referans uygulamamız önceki servis konularını bulmak için müşteri bazında izole edilmiş hafıza kullanır. Geçmiş bilgi, yeni bir rezervasyon veya fiyat onayı yerine geçmez.' : 'Our reference implementation recalls prior service topics using a memory engine isolated per customer. Historical discussion never replaces a fresh booking confirmation or authoritative pricing.'}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {icon:Brain,title:'Semantic Memory',detail:language==='tr'?'Servis kavramları ve çok dilli eş anlamlılar.':'Domain-specific concept embeddings and multilingual service synonyms.'},
                {icon:Search,title:'Hybrid Retrieval & Rank Fusion',detail:language==='tr'?'Sözcüksel ve anlamsal eşleşmeleri birleştirir.':'Combines lexical and semantic matches using weighted reciprocal rank fusion.'},
                {icon:Database,title:'PostgreSQL · pgvector · pg_trgm',detail:language==='tr'?'Kalıcı vektör önbelleği ve sınırlı geçmiş arama.':'Persistent vector cache and bounded historical retrieval; native extensions optional.'},
                {icon:History,title:'Episodic Memory & Context Builder',detail:language==='tr'?'Sınırlı geçmiş, açık yanıt bağlantıları ve yakın mesajlar.':'Bounded recent history, explicit reply anchors, nearby messages and provenance.'},
                {icon:Network,title:'Linked Workflow Context',detail:language==='tr'?'İş akışı durumu ve kaynak konuşma bağlantıları.':'Graph-like links between durable workflow state and exact conversation evidence.'},
                {icon:ShieldCheck,title:'Customer-Scoped Governance',detail:language==='tr'?'İzin kapsamı, 30 günlük erişim ve personel denetimi.':'Consent-scoped retrieval, 30-day retention, withdrawal and human oversight.'},
              ].map(({icon:Icon,title,detail})=><div key={title} className="rounded-lg border border-[#35586a] bg-[#193447] p-4"><Icon className="w-5 h-5 text-[#65f2d3] mb-2"/><div className="font-semibold text-sm">{title}</div><p className="text-xs text-slate-300 mt-2 leading-relaxed">{detail}</p></div>)}
            </div>
            <p className="text-xs text-slate-400 mt-6">{language==='tr'?'İzole referans uygulama · Üretim kullanımı ayrıca değerlendirilmelidir.':'Isolated reference implementation · Production use requires separate validation.'}</p>
          </div>
        </section>

        {/* Staff entry points */}
        <section className="scroll-reveal opacity-0 translate-y-8 transition-all duration-700 ease-out [&.reveal-active]:opacity-100 [&.reveal-active]:translate-y-0">
          <div className="flex items-center gap-4 mb-6">
            <h2 className="text-lg font-display font-bold text-on-surface-variant">{language === 'tr' ? 'Ekip girişi' : 'Staff access'}</h2>
            <div className="flex-1 h-px border-t border-dashed border-outline-variant"></div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              onClick={() => navigate('dashboard', { tab: 'technician' })}
              className="flex items-center gap-3 p-4 rounded-lg border border-outline-variant bg-surface hover:border-primary hover:shadow-sm transition-all cursor-pointer text-left"
            >
              <div className="w-10 h-10 rounded-md bg-surface-container flex items-center justify-center">
                <Wrench className="w-5 h-5 text-on-surface-variant" />
              </div>
              <div>
                <div className="font-semibold">{language === 'tr' ? 'Teknisyen paneli' : 'Technician dashboard'}</div>
                <div className="text-sm text-on-surface-variant">{language === 'tr' ? 'Atanan onarım kuyruğunu yönet' : 'Manage the assigned repair queue'}</div>
              </div>
              <ChevronRight className="w-5 h-5 text-on-surface-variant ml-auto" />
            </button>
            <button
              onClick={() => navigate('dashboard', { tab: 'admin' })}
              className="flex items-center gap-3 p-4 rounded-lg border border-outline-variant bg-surface hover:border-primary hover:shadow-sm transition-all cursor-pointer text-left"
            >
              <div className="w-10 h-10 rounded-md bg-surface-container flex items-center justify-center">
                <LayoutDashboard className="w-5 h-5 text-on-surface-variant" />
              </div>
              <div>
                <div className="font-semibold">{language === 'tr' ? 'Yönetici paneli' : 'Admin dashboard'}</div>
                <div className="text-sm text-on-surface-variant">{language === 'tr' ? 'Genel görünüm ve analiz' : 'Overview & analytics (preview)'}</div>
              </div>
              <ChevronRight className="w-5 h-5 text-on-surface-variant ml-auto" />
            </button>
          </div>
        </section>

      </div>

      {/* Sticky Bottom Action Bar (Mobile Only) */}
      <div className="fixed bottom-0 left-0 w-full bg-background/85 backdrop-blur-md border-t border-outline-variant p-4 md:hidden z-50">
        <button
          onClick={startBooking}
          className="w-full h-14 px-6 bg-primary text-on-primary rounded-md font-semibold text-base hover:bg-primary-hover active:bg-primary-pressed transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm"
        >
          {t('checkRepairPrice')}
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
