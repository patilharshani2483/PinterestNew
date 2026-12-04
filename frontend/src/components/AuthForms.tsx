import { useState } from 'react';
import { Link } from 'react-router';
import { Eye, EyeOff } from 'lucide-react';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { useQuery } from '@/hooks';
import { api, ApiRequestError } from '@/services/api';
import { cn } from '@/utils';
import { Button } from './Button';
import { FieldShell, TextField, inputClass } from './Field';
import { BrandMark } from './Icons';

const INTEREST_OPTIONS = [
  { slug: 'fashion', label: 'Fashion' },
  { slug: 'beauty', label: 'Beauty' },
  { slug: 'home-decor', label: 'Home Decor' },
  { slug: 'food', label: 'Food' },
  { slug: 'travel', label: 'Travel' },
  { slug: 'photography', label: 'Photography' },
  { slug: 'art', label: 'Art' },
  { slug: 'technology', label: 'Technology' },
  { slug: 'architecture', label: 'Architecture' },
  { slug: 'fitness', label: 'Fitness' },
  { slug: 'diy', label: 'DIY' },
  { slug: 'wedding', label: 'Wedding' },
  { slug: 'lifestyle', label: 'Lifestyle' },
  { slug: 'design', label: 'Design' },
];

function PasswordField({
  label,
  value,
  onChange,
  error,
  autoComplete,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  autoComplete?: string;
  placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <FieldShell label={label} error={error}>
      {(id, desc) => (
        <div className="relative">
          <input
            id={id}
            type={show ? 'text' : 'password'}
            aria-describedby={desc}
            aria-invalid={!!error}
            autoComplete={autoComplete}
            placeholder={placeholder}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={cn(inputClass(error), 'h-12 pr-12')}
          />
          <button
            type="button"
            aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            onClick={() => setShow((s) => !s)}
            className="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-xl text-muted hover:bg-wash hover:text-ink"
          >
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      )}
    </FieldShell>
  );
}

export function LoginForm({
  onSuccess,
  onSwitchMode,
}: {
  onSuccess?: () => void;
  onSwitchMode?: (mode: 'register' | 'forgot') => void;
}) {
  const { signIn } = useOwner();
  const toast = useToast();
  const providers = useQuery('auth:providers', api.authProviders);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) return setError('Enter your email or username');
    if (!password) return setError('Enter your password');
    setBusy(true);
    setError('');
    try {
      await signIn(identifier.trim(), password, rememberMe);
      toast('Welcome back!');
      onSuccess?.();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 text-left">
      <div className="mb-1 flex flex-col items-center text-center">
        <BrandMark size={36} />
        <h2 className="mt-3 text-2xl font-bold">Welcome to Pinterest</h2>
        <p className="mt-1 text-sm text-muted">Log in to save Pins, create boards, and follow creators</p>
      </div>

      {error && <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-2.5 text-sm text-brand-dark">{error}</p>}

      <TextField
        label="Email or username"
        autoFocus
        autoComplete="username"
        autoCapitalize="none"
        placeholder="Email or username"
        value={identifier}
        onChange={(e) => {
          setIdentifier(e.target.value);
          setError('');
        }}
      />
      <PasswordField
        label="Password"
        autoComplete="current-password"
        placeholder="Password"
        value={password}
        onChange={(v) => {
          setPassword(v);
          setError('');
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <label className="flex cursor-pointer items-center gap-2 select-none">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            className="size-4 accent-[#e60023]"
          />
          <span>Keep me signed in</span>
        </label>
        {onSwitchMode ? (
          <button type="button" onClick={() => onSwitchMode('forgot')} className="font-semibold hover:underline">
            Forgot your password?
          </button>
        ) : (
          <Link to="/forgot-password" className="font-semibold hover:underline">
            Forgot your password?
          </Link>
        )}
      </div>

      <Button type="submit" variant="red" size="lg" disabled={busy}>
        {busy ? 'Logging in…' : 'Log in'}
      </Button>

      {providers.data?.googleEnabled && (
        <p className="text-center text-xs text-muted">Google Sign-In is configured on this domain.</p>
      )}

      <p className="pt-2 text-center text-sm text-muted">
        Not on Pinterest yet?{' '}
        {onSwitchMode ? (
          <button type="button" onClick={() => onSwitchMode('register')} className="font-semibold text-ink hover:underline">
            Sign up
          </button>
        ) : (
          <Link to="/register" className="font-semibold text-ink hover:underline">
            Sign up
          </Link>
        )}
      </p>
    </form>
  );
}

export function RegisterForm({
  onSuccess,
  onSwitchMode,
}: {
  onSuccess?: () => void;
  onSwitchMode?: (mode: 'login') => void;
}) {
  const { register } = useOwner();
  const toast = useToast();
  const [form, setForm] = useState({ email: '', name: '', username: '', password: '', confirmPassword: '' });
  const [interests, setInterests] = useState<string[]>(['fashion', 'design', 'home-decor']);
  const [requireFollowApproval, setRequireFollowApproval] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '', form: '' }));
  };

  const toggleInterest = (slug: string) => {
    setInterests((list) => (list.includes(slug) ? list.filter((x) => x !== slug) : [...list, slug].slice(0, 10)));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Enter a valid email address';
    if (!form.name.trim()) errs.name = 'Enter your display name';
    if (!/^[a-z0-9_.-]{2,30}$/i.test(form.username.trim())) errs.username = 'Use 2-30 letters, numbers, dots, dashes or underscores';
    if (form.password.length < 8) errs.password = 'Use at least 8 characters';
    if (form.password !== form.confirmPassword) errs.confirmPassword = 'Passwords do not match';
    if (Object.keys(errs).length) return setErrors(errs);

    setBusy(true);
    try {
      await register({
        email: form.email.trim(),
        name: form.name.trim(),
        username: form.username.trim(),
        password: form.password,
        confirmPassword: form.confirmPassword,
        interests,
        requireFollowApproval,
      });
      toast('Account created! Welcome to Pinterest');
      onSuccess?.();
    } catch (err) {
      const fields = err instanceof ApiRequestError ? err.fields : {};
      setErrors(Object.keys(fields).length ? fields : { form: (err as Error).message });
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3.5 text-left">
      <div className="mb-1 flex flex-col items-center text-center">
        <BrandMark size={36} />
        <h2 className="mt-3 text-2xl font-bold">Sign up to see more</h2>
        <p className="mt-1 text-sm text-muted">Find new ideas to try and save your favorites</p>
      </div>

      {errors.form && <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-2.5 text-sm text-brand-dark">{errors.form}</p>}

      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        value={form.email}
        onChange={(e) => set('email')(e.target.value)}
        error={errors.email}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Display name"
          autoComplete="name"
          placeholder="Your name"
          value={form.name}
          onChange={(e) => set('name')(e.target.value)}
          error={errors.name}
        />
        <TextField
          label="Username"
          autoComplete="username"
          autoCapitalize="none"
          placeholder="username"
          value={form.username}
          onChange={(e) => set('username')(e.target.value)}
          error={errors.username}
        />
      </div>
      <PasswordField
        label="Password"
        autoComplete="new-password"
        placeholder="Create a password (8+ chars)"
        value={form.password}
        onChange={set('password')}
        error={errors.password}
      />
      <PasswordField
        label="Confirm password"
        autoComplete="new-password"
        placeholder="Re-enter password"
        value={form.confirmPassword}
        onChange={set('confirmPassword')}
        error={errors.confirmPassword}
      />

      <div>
        <p className="mb-2 text-sm">Pick a few interests (personalizes your feed)</p>
        <div className="flex flex-wrap gap-1.5">
          {INTEREST_OPTIONS.map((i) => {
            const active = interests.includes(i.slug);
            return (
              <button
                key={i.slug}
                type="button"
                aria-pressed={active}
                onClick={() => toggleInterest(i.slug)}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-semibold transition-colors',
                  active ? 'bg-ink text-white' : 'bg-fill text-ink hover:bg-fill-hover',
                )}
              >
                {i.label}
              </button>
            );
          })}
        </div>
      </div>

      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl bg-wash px-3.5 py-2.5 text-sm">
        <span>
          <span className="block font-semibold">Approve follow requests</span>
          <span className="text-xs text-muted">Require approval when people request to follow you</span>
        </span>
        <input
          type="checkbox"
          checked={requireFollowApproval}
          onChange={(e) => setRequireFollowApproval(e.target.checked)}
          className="size-4 accent-[#e60023]"
        />
      </label>

      <Button type="submit" variant="red" size="lg" disabled={busy} className="mt-1">
        {busy ? 'Creating account…' : 'Create account'}
      </Button>

      <p className="pt-1 text-center text-sm text-muted">
        Already a member?{' '}
        {onSwitchMode ? (
          <button type="button" onClick={() => onSwitchMode('login')} className="font-semibold text-ink hover:underline">
            Log in
          </button>
        ) : (
          <Link to="/login" className="font-semibold text-ink hover:underline">
            Log in
          </Link>
        )}
      </p>
    </form>
  );
}

export function ForgotPasswordForm({
  onDone,
  onSwitchLogin,
}: {
  onDone?: () => void;
  onSwitchLogin?: () => void;
}) {
  const toast = useToast();
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const requestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return setError('Enter your account email');
    setBusy(true);
    setError('');
    try {
      const res = await api.forgotPassword(email.trim());
      setInfo(res.message);
      if (res.devResetToken) setToken(res.devResetToken);
      setStep('reset');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const applyReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim()) return setError('Enter the reset token');
    if (password.length < 8) return setError('Password must be at least 8 characters');
    if (password !== confirmPassword) return setError('Passwords do not match');
    setBusy(true);
    setError('');
    try {
      const res = await api.resetPassword({ token: token.trim(), password, confirmPassword });
      toast(res.message);
      onDone?.();
      onSwitchLogin?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (step === 'reset') {
    return (
      <form onSubmit={applyReset} noValidate className="flex flex-col gap-4 text-left">
        <div className="text-center">
          <h2 className="text-2xl font-bold">Reset password</h2>
          {info && <p className="mt-1 text-sm text-muted">{info}</p>}
        </div>
        {error && <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-2.5 text-sm text-brand-dark">{error}</p>}
        <TextField label="Reset token" value={token} onChange={(e) => setToken(e.target.value)} />
        <PasswordField label="New password" value={password} onChange={setPassword} autoComplete="new-password" />
        <PasswordField label="Confirm new password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
        <Button type="submit" variant="red" size="lg" disabled={busy}>
          {busy ? 'Updating…' : 'Update password'}
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={requestReset} noValidate className="flex flex-col gap-4 text-left">
      <div className="flex flex-col items-center text-center">
        <BrandMark size={36} />
        <h2 className="mt-3 text-2xl font-bold">Reset your password</h2>
        <p className="mt-1 text-sm text-muted">Enter your email address and we will prepare a reset token.</p>
      </div>
      {error && <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-2.5 text-sm text-brand-dark">{error}</p>}
      <TextField
        label="Email"
        type="email"
        autoFocus
        placeholder="you@example.com"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setError('');
        }}
      />
      <Button type="submit" variant="red" size="lg" disabled={busy}>
        {busy ? 'Sending…' : 'Send reset instructions'}
      </Button>
      <p className="text-center text-sm">
        {onSwitchLogin ? (
          <button type="button" onClick={onSwitchLogin} className="font-semibold hover:underline">
            Back to log in
          </button>
        ) : (
          <Link to="/login" className="font-semibold hover:underline">
            Back to log in
          </Link>
        )}
      </p>
    </form>
  );
}
