import { Navigate, useLocation, useNavigate } from 'react-router';
import { ForgotPasswordForm, LoginForm, RegisterForm } from '@/components/AuthForms';
import { Spinner } from '@/components/States';
import { useOwner } from '@/context/OwnerContext';
import { useDocumentTitle } from '@/hooks';

export function AuthPage({ mode }: { mode: 'login' | 'register' | 'forgot' }) {
  const { isAuthenticated, ready } = useOwner();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  useDocumentTitle(mode === 'login' ? 'Log in' : mode === 'register' ? 'Sign up' : 'Forgot password');

  if (!ready) return <Spinner />;
  if (isAuthenticated) return <Navigate to={from} replace />;

  const done = () => navigate(from, { replace: true });

  return (
    <div className="flex min-h-[calc(100vh-140px)] items-center justify-center px-4 py-10">
      <div className="w-full max-w-[440px] rounded-[32px] border border-line bg-white p-6 shadow-(--shadow-sheet) sm:p-8">
        {mode === 'login' && <LoginForm onSuccess={done} />}
        {mode === 'register' && <RegisterForm onSuccess={done} />}
        {mode === 'forgot' && <ForgotPasswordForm onDone={() => navigate('/login', { replace: true })} />}
      </div>
    </div>
  );
}
