import { useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';
import { Bell, Bookmark, Check, ChevronDown, LogOut, Pencil, PlusSquare, User } from 'lucide-react';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { useUI } from '@/context/UIContext';
import { cn } from '@/utils';
import { Avatar } from './Avatar';
import { Button, IconButton } from './Button';
import { BrandMark } from './Icons';
import { MessagesButton } from './MessagesButton';
import { NotificationsButton } from './NotificationsButton';
import { MenuItem, Popover } from './Popover';
import { SearchBar } from './SearchBar';

const navClass = ({ isActive }: { isActive: boolean }) =>
  cn('hidden h-12 items-center rounded-2xl px-4 font-semibold lg:flex', isActive ? 'bg-ink text-white' : 'hover:bg-wash');

export function Header() {
  const { user, isAuthenticated } = useOwner();
  return (
    <header className="fixed inset-x-0 top-0 z-40 flex h-16 items-center gap-1.5 border-line bg-white px-2.5 max-md:border-b md:h-20 md:gap-2 md:px-3">
      <Link to="/" aria-label="Pinterest home" className="grid size-11 shrink-0 place-items-center rounded-2xl hover:bg-wash md:size-12">
        <BrandMark size={28} />
      </Link>
      <nav aria-label="Primary" className="flex">
        <NavLink to="/" end className={navClass}>Home</NavLink>
        <NavLink to="/explore" className={navClass}>Explore</NavLink>
        {isAuthenticated && <NavLink to="/create" className={navClass}>Create</NavLink>}
      </nav>
      <SearchBar />
      {isAuthenticated ? (
        <div className="flex shrink-0 items-center">
          <NotificationsButton />
          <MessagesButton />
          <Link to="/profile" aria-label="Your profile" className="hidden size-12 place-items-center rounded-2xl hover:bg-wash md:grid">
            <Avatar profile={user ?? undefined} size={30} />
          </Link>
          <AccountMenu />
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-1.5">
          <Link to="/login" className="inline-flex h-10 items-center justify-center rounded-2xl bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark md:h-11 md:px-4 md:text-[15px]">
            Log in
          </Link>
          <Link to="/register" className="hidden h-10 items-center justify-center rounded-2xl bg-fill px-3.5 text-sm font-semibold text-ink hover:bg-fill-hover sm:inline-flex md:h-11 md:px-4 md:text-[15px]">
            Sign up
          </Link>
        </div>
      )}
    </header>
  );
}

function AccountMenu() {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const { user, isOwner, signOut } = useOwner();
  const ui = useUI();
  const toast = useToast();
  const navigate = useNavigate();

  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  const handleLogout = () => {
    setOpen(false);
    void signOut().then(
      () => {
        toast('You have been logged out');
        navigate('/login', { replace: true });
      },
      (e: Error) => toast(e.message),
    );
  };

  return (
    <>
      <IconButton ref={ref} label="Account menu" size="sm" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)} className="hidden md:grid">
        <ChevronDown size={20} strokeWidth={3} />
      </IconButton>
      <button type="button" aria-label="Account menu" className="grid size-10 place-items-center md:hidden" onClick={() => setOpen(true)}>
        <Avatar profile={user ?? undefined} size={28} />
      </button>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} label="Account" width={300}>
        <div className="p-2">
          <p className="px-2 pt-2 pb-1 text-xs text-muted">Currently in</p>
          <Link to="/profile" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg bg-fill p-2 hover:bg-fill-hover">
            <Avatar profile={user ?? undefined} size={52} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{user?.name ?? 'User'}</span>
              <span className="block truncate text-sm text-muted">@{user?.username ?? 'account'}{isOwner ? ' · Owner' : ''}</span>
            </span>
            <Check size={20} />
          </Link>
          <p className="px-2 pt-4 pb-1 text-xs text-muted">Your account</p>
          <MenuItem icon={<User size={20} />} onClick={run(() => navigate('/profile'))}>Your profile</MenuItem>
          <MenuItem icon={<Bookmark size={20} />} onClick={run(() => navigate('/saved'))}>Saved &amp; Boards</MenuItem>
          <MenuItem icon={<PlusSquare size={20} />} onClick={run(() => navigate('/create'))}>Create Pin</MenuItem>
          <MenuItem icon={<Bell size={20} />} onClick={run(() => navigate('/notifications'))}>Notifications</MenuItem>
          <MenuItem icon={<Pencil size={20} />} onClick={run(() => ui.open({ type: 'edit-profile' }))}>Edit profile</MenuItem>
          <div className="mt-1 border-t border-line pt-1">
            <MenuItem icon={<LogOut size={20} />} danger onClick={handleLogout}>
              Log out
            </MenuItem>
          </div>
          {!user && (
            <div className="p-2">
              <Button variant="red" className="w-full" onClick={run(() => ui.open({ type: 'auth', mode: 'login' }))}>Log in</Button>
            </div>
          )}
        </div>
      </Popover>
    </>
  );
}
