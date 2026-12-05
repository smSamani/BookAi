import React, { useState } from 'react';
import { AlertCircle, KeyRound, LoaderCircle, LogIn } from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { useStaffAuth } from '../context/StaffAuthContext';
import { ApiError } from '../api/client';
import { Button, Card, StateBlock } from '../components/ui';

export const StaffLoginPage: React.FC = () => {
  const { language } = useLocale();
  const { login } = useStaffAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
    } catch (candidate) {
      if (candidate instanceof ApiError && candidate.status === 503) {
        setError(language === 'tr' ? 'Personel girişi PostgreSQL çalışma modunda kullanılabilir.' : 'Staff sign-in is available in PostgreSQL runtime mode.');
      } else {
        setError(language === 'tr' ? 'E-posta veya parola hatalı.' : 'The email or password is incorrect.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100svh] w-full flex items-center justify-center bg-surface-container-low px-5 py-10">
      <Card className="w-full max-w-md p-7">
        <div className="flex items-center gap-3 mb-7">
          <div className="w-10 h-10 rounded-md bg-primary text-on-primary flex items-center justify-center"><KeyRound className="w-5 h-5" /></div>
          <div>
            <p className="text-xs uppercase tracking-widest text-on-surface-variant">iFixNow</p>
            <h1 className="text-2xl font-display font-bold">{language === 'tr' ? 'Personel girişi' : 'Staff sign in'}</h1>
          </div>
        </div>
        {error && <div className="mb-5"><StateBlock tone="error" icon={<AlertCircle className="w-5 h-5" />} title={language === 'tr' ? 'Giriş yapılamadı' : 'Sign-in failed'} description={error} /></div>}
        <form onSubmit={submit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            {language === 'tr' ? 'E-posta' : 'Email'}
            <input required type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} className="h-11 rounded-md border border-outline-variant bg-surface px-3 font-normal outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            {language === 'tr' ? 'Parola' : 'Password'}
            <input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="h-11 rounded-md border border-outline-variant bg-surface px-3 font-normal outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
          </label>
          <Button type="submit" disabled={busy} className="mt-2 justify-center">
            {busy ? <LoaderCircle className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
            {language === 'tr' ? 'Giriş yap' : 'Sign in'}
          </Button>
        </form>
      </Card>
    </div>
  );
};
