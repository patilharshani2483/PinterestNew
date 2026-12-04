import { useState } from 'react';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { Button } from './Button';
import { TextField } from './Field';

export function SignInForm({ onDone }: { onDone?: () => void }) {
  const { signIn } = useOwner();
  const toast = useToast();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await signIn(username.trim(), password, true);
      toast('Signed in');
      onDone?.();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4 text-left">
      <TextField
        label="Username or email"
        autoFocus
        autoComplete="username"
        autoCapitalize="none"
        maxLength={120}
        value={username}
        onChange={(e) => {
          setUsername(e.target.value);
          setError('');
        }}
      />
      <TextField
        label="Password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => {
          setPassword(e.target.value);
          setError('');
        }}
        error={error}
      />
      <Button type="submit" variant="red" size="lg" disabled={!username.trim() || !password || busy}>
        {busy ? 'Checking…' : 'Log in'}
      </Button>
    </form>
  );
}
