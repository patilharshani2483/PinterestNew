import { useRef, useState } from 'react';
import { ArrowLeft, MessageCircleMore, Trash2 } from 'lucide-react';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { useQuery } from '@/hooks';
import { useProfile } from '@/hooks/useProfile';
import { api, ApiRequestError } from '@/services/api';
import { queryCache } from '@/services/queryCache';
import type { Message } from '@/types';
import { cn, timeAgo } from '@/utils';
import { Avatar } from './Avatar';
import { Button, IconButton, buttonClass } from './Button';
import { TextArea, TextField } from './Field';
import { Popover } from './Popover';
import { ErrorState, Spinner } from './States';

/** Visitors write to the owner; the owner reads the inbox. */
export function MessagesButton() {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const { isOwner } = useOwner();
  const inbox = useQuery(isOwner ? 'messages' : null, api.messages);
  const unread = inbox.data?.filter((m) => !m.read).length ?? 0;
  const close = () => setOpen(false);
  return (
    <>
      <span className="relative">
        <IconButton ref={ref} label={unread ? `Messages, ${unread} new` : 'Messages'} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)} className="max-md:size-10">
          <MessageCircleMore size={24} strokeWidth={2.2} />
        </IconButton>
        {unread > 0 && <span className="pointer-events-none absolute top-1 right-0.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-brand px-1 text-[11px] font-bold text-white">{unread}</span>}
      </span>
      <Popover anchor={ref} open={open} onClose={close} label="Messages" width={360}>
        <div className="p-4">{isOwner ? <Inbox inbox={inbox} /> : <Compose onSent={close} />}</div>
      </Popover>
    </>
  );
}

function Compose({ onSent }: { onSent: () => void }) {
  const { data: profile } = useProfile();
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', body: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await api.sendMessage(form);
      toast(`Message sent to ${profile?.name ?? 'the owner'}`);
      onSent();
    } catch (error) {
      const fields = error instanceof ApiRequestError ? error.fields : {};
      setErrors(Object.keys(fields).length ? fields : { body: (error as Error).message });
    } finally {
      setSending(false);
    }
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="flex items-center gap-3 pb-1">
        <Avatar profile={profile} size={40} />
        <div>
          <h2 className="font-semibold">Message {profile?.name}</h2>
          <p className="text-sm text-muted">Replies go to your email</p>
        </div>
      </div>
      <TextField label="Your name" value={form.name} onChange={set('name')} error={errors.name} autoComplete="name" maxLength={60} />
      <TextField label="Email" type="email" value={form.email} onChange={set('email')} error={errors.email} autoComplete="email" maxLength={120} />
      <TextArea label="Message" rows={4} value={form.body} onChange={set('body')} error={errors.body} maxLength={2000} />
      <Button type="submit" variant="red" size="lg" disabled={sending}>{sending ? 'Sending…' : 'Send'}</Button>
    </form>
  );
}

function Inbox({ inbox }: { inbox: ReturnType<typeof useQuery<Message[]>> }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const toast = useToast();
  const current = inbox.data?.find((m) => m.id === openId);

  const replace = (messages: Message[]) => {
    queryCache.set('messages', messages);
    inbox.retry();
  };
  const read = async (m: Message) => {
    setOpenId(m.id);
    if (m.read) return;
    try {
      await api.readMessage(m.id);
      replace(inbox.data!.map((x) => (x.id === m.id ? { ...x, read: true } : x)));
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const remove = async (m: Message) => {
    try {
      await api.deleteMessage(m.id);
      setOpenId(null);
      replace(inbox.data!.filter((x) => x.id !== m.id));
      toast('Message deleted');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  if (inbox.loading) return <Spinner />;
  if (inbox.error) return <ErrorState error={inbox.error} onRetry={inbox.retry} />;
  if (current) {
    return (
      <div>
        <div className="flex items-center justify-between">
          <IconButton label="Back to inbox" size="sm" onClick={() => setOpenId(null)}><ArrowLeft size={20} /></IconButton>
          <IconButton label="Delete message" size="sm" onClick={() => void remove(current)}><Trash2 size={18} /></IconButton>
        </div>
        <h2 className="mt-2 font-semibold">{current.name}</h2>
        <p className="text-sm break-all text-muted">{current.email} · {timeAgo(current.createdAt)}</p>
        <p className="my-4 rounded-2xl bg-fill p-4 break-words whitespace-pre-wrap">{current.body}</p>
        <a href={`mailto:${encodeURIComponent(current.email)}`} className={cn(buttonClass('red', 'lg'), 'w-full')}>Reply by email</a>
      </div>
    );
  }
  return (
    <>
      <h2 className="pb-3 text-center font-semibold">Inbox</h2>
      {inbox.data!.length === 0 && <p className="py-10 text-center text-muted">No messages yet. Notes from visitors land here.</p>}
      <ul>
        {inbox.data!.map((m) => (
          <li key={m.id}>
            <button type="button" onClick={() => void read(m)} className="flex w-full items-center gap-3 rounded-2xl p-2 text-left hover:bg-wash">
              <Avatar profile={{ name: m.name, avatarUrl: null }} size={44} />
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate', !m.read && 'font-semibold')}>{m.name}</span>
                <span className="block truncate text-sm text-muted">{m.body}</span>
              </span>
              <span className="text-xs text-muted">{timeAgo(m.createdAt)}</span>
              {!m.read && <span className="size-2.5 rounded-full bg-brand" aria-label="Unread" />}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
