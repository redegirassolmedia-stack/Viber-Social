import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../../lib/api.ts';
import type { AuthUserDTO, RoutePage } from '../../lib/types.ts';
import { Logo } from '../ui/Logo.tsx';

interface AuthViewProps {
  mode: 'login' | 'register' | 'recover';
  onNavigate: (page: RoutePage) => void;
  onAuthenticated: (token: string, user: AuthUserDTO, verificationDemoCode?: string) => void;
  onDemoLogin: () => Promise<void>;
  demoLoading: boolean;
  onToast: (message: string, tone: 'success' | 'error' | 'info') => void;
}

export function AuthView({
  mode,
  onNavigate,
  onAuthenticated,
  onDemoLogin,
  demoLoading,
  onToast,
}: AuthViewProps) {
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [requiresMfa, setRequiresMfa] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Recovery flow
  const [recoverStep, setRecoverStep] = useState<'request' | 'reset'>('request');
  const [recoverCode, setRecoverCode] = useState('');
  const [demoRecoverHint, setDemoRecoverHint] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post<{ token: string; user: AuthUserDTO }>('/api/auth/login', {
        identifier,
        password,
        totpCode: totpCode || undefined,
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      if (err instanceof ApiError && err.data?.requiresMfa) {
        setRequiresMfa(true);
      }
      setError(err instanceof Error ? err.message : 'Não foi possível iniciar sessão.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!acceptedTerms) {
      setError('Aceite a Política de Privacidade e os Termos de Utilização para continuar.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post<{
        token: string;
        user: AuthUserDTO;
        verificationDemoCode?: string;
      }>('/api/auth/register', {
        displayName,
        username,
        identifier,
        password,
        acceptedTerms,
      });
      onAuthenticated(res.token, res.user, res.verificationDemoCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar conta.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecoverRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post<{ message: string; recoveryDemoCode?: string }>(
        '/api/auth/recover/request',
        { identifier }
      );
      if (res.recoveryDemoCode) setDemoRecoverHint(res.recoveryDemoCode);
      setRecoverStep('reset');
      onToast(res.message, 'info');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao pedir recuperação.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecoverReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post<{ message: string }>('/api/auth/recover/reset', {
        identifier,
        code: recoverCode,
        newPassword,
      });
      onToast(res.message, 'success');
      setRecoverStep('request');
      setDemoRecoverHint('');
      onNavigate('login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao redefinir palavra-passe.');
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full rounded-xl border border-[#B9C0F0] dark:border-[#3E3194] bg-white dark:bg-[#0B092A] px-3.5 py-2.5 text-sm text-[#120E3A] dark:text-[#F4F3FF] placeholder:text-[#686399] focus:border-[#5B18F5] dark:focus:border-[#22B8FF] focus:ring-2 focus:ring-[#22B8FF]/20 outline-none min-h-[44px] transition-colors';

  return (
    <div className="min-h-screen bg-[#F0F2FF] dark:bg-[#080720] text-[#120E3A] dark:text-[#F4F3FF] flex flex-col">
      <header className="h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between max-w-6xl w-full mx-auto">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="inline-flex items-center gap-2 text-sm text-[#4B4778] dark:text-[#B2AEE6] hover:text-[#120E3A] dark:hover:text-white min-h-[40px]"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar ao início
        </button>
        <Logo size="sm" />
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl vs-card-cosmic overflow-hidden">
          <div className="h-1.5 w-full vs-brand-bar" aria-hidden="true" />
          <div className="p-6 sm:p-8">
            <div className="flex justify-center mb-5">
              <Logo size="md" />
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-center">
              {mode === 'login' && 'Iniciar sessão'}
              {mode === 'register' && 'Criar conta no Viber Social'}
              {mode === 'recover' && 'Recuperar acesso à conta'}
            </h1>
            <p className="mt-1.5 text-sm text-[#4B4778] dark:text-[#B2AEE6] text-center">
              {mode === 'login' && 'Conecte · Partilhe · Interaja em tempo real.'}
              {mode === 'register' && 'Registo rápido com privacidade por defeito e conformidade RGPD.'}
              {mode === 'recover' && 'Gere um código temporário para redefinir a sua palavra-passe.'}
            </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-sm text-red-800 dark:text-red-200"
            >
              {error}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-id" className="block text-sm font-medium mb-1.5">
                  E-mail, telefone ou utilizador
                </label>
                <input
                  id="login-id"
                  type="text"
                  autoComplete="username"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="exemplo@dominio.pt"
                  className={inputClass}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="login-pw" className="block text-sm font-medium">
                    Palavra-passe
                  </label>
                  <button
                    type="button"
                    onClick={() => onNavigate('recover')}
                    className="text-xs font-medium text-[#5B18F5] dark:text-[#38BDF8] hover:underline"
                  >
                    Esqueceu-se?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="login-pw"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Introduza a palavra-passe"
                    className={`${inputClass} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-[#555187]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {requiresMfa && (
                <div>
                  <label htmlFor="login-mfa" className="block text-sm font-medium mb-1.5">
                    Código de verificação 2FA
                  </label>
                  <input
                    id="login-mfa"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="000000"
                    className={`${inputClass} font-mono tracking-widest`}
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl vs-btn-primary py-2.5 px-4 text-sm font-semibold min-h-[46px]"
              >
                {loading ? 'A verificar…' : 'Entrar'}
              </button>

              <div className="pt-2 border-t border-[#D4D8F7] dark:border-[#312875] space-y-2.5">
                <button
                  type="button"
                  onClick={onDemoLogin}
                  disabled={demoLoading}
                  className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] hover:bg-[#E8ECFF] dark:hover:bg-[#221C66] py-2.5 px-4 text-sm font-medium transition-colors min-h-[44px] disabled:opacity-60"
                >
                  {demoLoading ? 'A abrir conta de demonstração…' : 'Explorar como Sofia Mendes (demo)'}
                </button>
                <p className="text-center text-xs text-[#4B4778] dark:text-[#686399]">
                  Ainda não tem conta?{' '}
                  <button
                    type="button"
                    onClick={() => onNavigate('register')}
                    className="font-semibold text-[#5B18F5] dark:text-[#38BDF8] hover:underline"
                  >
                    Registar
                  </button>
                </p>
              </div>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="mt-6 space-y-4">
              <div>
                <label htmlFor="reg-name" className="block text-sm font-medium mb-1.5">
                  Nome de apresentação
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ex.: Ana Ribeiro"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="reg-user" className="block text-sm font-medium mb-1.5">
                  Nome de utilizador único
                </label>
                <input
                  id="reg-user"
                  type="text"
                  required
                  pattern="[a-zA-Z0-9._]{3,28}"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ana.ribeiro"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="reg-id" className="block text-sm font-medium mb-1.5">
                  E-mail ou número de telefone
                </label>
                <input
                  id="reg-id"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="ana@exemplo.pt ou +351 910 000 000"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="reg-pw" className="block text-sm font-medium mb-1.5">
                  Palavra-passe (mín. 8 caracteres)
                </label>
                <input
                  id="reg-pw"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Escolha uma palavra-passe forte"
                  className={inputClass}
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#4B4778] dark:text-[#B2AEE6] cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-[#5B18F5]"
                />
                <span>
                  Li e aceito os{' '}
                  <button type="button" onClick={() => onNavigate('help')} className="underline text-[#120E3A] dark:text-[#F4F3FF]">
                    Termos de Utilização
                  </button>{' '}
                  e a{' '}
                  <button type="button" onClick={() => onNavigate('help')} className="underline text-[#120E3A] dark:text-[#F4F3FF]">
                    Política de Privacidade (RGPD)
                  </button>.
                </span>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg vs-btn-primary py-2.5 px-4 text-sm font-semibold min-h-[44px]"
              >
                {loading ? 'A criar conta…' : 'Criar conta'}
              </button>

              <p className="text-center text-xs text-[#4B4778] dark:text-[#686399]">
                Já tem conta?{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="font-semibold text-[#5B18F5] dark:text-[#38BDF8] hover:underline"
                >
                  Iniciar sessão
                </button>
              </p>
            </form>
          )}

          {mode === 'recover' && recoverStep === 'request' && (
            <form onSubmit={handleRecoverRequest} className="mt-6 space-y-4">
              <div>
                <label htmlFor="rec-id" className="block text-sm font-medium mb-1.5">
                  E-mail ou telefone registado
                </label>
                <input
                  id="rec-id"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="exemplo@dominio.pt"
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-[#5B18F5] hover:bg-[#4A12CC] dark:bg-[#6A1BFF] dark:text-[#FFFFFF] text-white py-2.5 px-4 text-sm font-semibold min-h-[44px]"
              >
                {loading ? 'A gerar código…' : 'Enviar código de recuperação'}
              </button>
              <p className="text-center text-xs text-[#4B4778] dark:text-[#686399]">
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="font-semibold text-[#5B18F5] dark:text-[#38BDF8] hover:underline"
                >
                  Voltar ao login
                </button>
              </p>
            </form>
          )}

          {mode === 'recover' && recoverStep === 'reset' && (
            <form onSubmit={handleRecoverReset} className="mt-6 space-y-4">
              {demoRecoverHint && (
                <div className="rounded-lg border border-violet-200 dark:border-violet-900 bg-violet-50 dark:bg-violet-950/40 px-3.5 py-2.5 text-xs text-violet-900 dark:text-violet-200">
                  Código de demonstração (em produção seria enviado por e-mail/SMS):{' '}
                  <strong className="font-mono">{demoRecoverHint}</strong>
                </div>
              )}
              <div>
                <label htmlFor="rec-code" className="block text-sm font-medium mb-1.5">
                  Código de 6 dígitos
                </label>
                <input
                  id="rec-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={recoverCode}
                  onChange={(e) => setRecoverCode(e.target.value)}
                  className={`${inputClass} font-mono tracking-widest`}
                />
              </div>
              <div>
                <label htmlFor="rec-newpw" className="block text-sm font-medium mb-1.5">
                  Nova palavra-passe (mín. 8 caracteres)
                </label>
                <input
                  id="rec-newpw"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-[#5B18F5] hover:bg-[#4A12CC] dark:bg-[#6A1BFF] dark:text-[#FFFFFF] text-white py-2.5 px-4 text-sm font-semibold min-h-[44px]"
              >
                {loading ? 'A atualizar…' : 'Alterar palavra-passe'}
              </button>
            </form>
          )}

          <div className="mt-6 pt-4 border-t border-[#D4D8F7] dark:border-[#312875] flex items-center justify-between text-xs text-[#4B4778] dark:text-[#686399]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#5B18F5] dark:text-[#38BDF8]" />
              Protegido por scrypt e sessões seguras
            </span>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="hover:underline font-medium"
            >
              Painel Admin
            </button>
          </div>
          </div>
        </div>
      </main>
    </div>
  );
}
