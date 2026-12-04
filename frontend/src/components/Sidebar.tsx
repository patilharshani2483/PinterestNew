import { NavLink } from 'react-router';
import { motion } from 'framer-motion';
import { Bell, Bookmark, Compass, House, PanelLeftClose, PanelLeftOpen, Plus, User } from 'lucide-react';
import { useOwner } from '@/context/OwnerContext';
import { cn } from '@/utils';

export const SIDEBAR = { collapsed: 72, expanded: 232 };

export function Sidebar({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  const { isAuthenticated } = useOwner();
  const items = [
    { to: '/', label: 'Home', icon: House },
    { to: '/explore', label: 'Explore', icon: Compass },
    { to: '/create', label: 'Create', icon: Plus },
    ...(isAuthenticated
      ? [
          { to: '/notifications', label: 'Updates', icon: Bell },
          { to: '/profile', label: 'Your Profile', icon: User },
          { to: '/saved', label: 'Saved', icon: Bookmark },
        ]
      : []),
  ];

  return (
    <motion.aside
      initial={false}
      animate={{ width: expanded ? SIDEBAR.expanded : SIDEBAR.collapsed }}
      transition={{ type: 'spring', stiffness: 420, damping: 40 }}
      className="fixed top-20 bottom-0 left-0 z-30 hidden overflow-hidden bg-white md:block"
    >
      <nav aria-label="Sidebar" className="flex h-full flex-col gap-1 p-3 pt-1">
        {items.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            title={expanded ? undefined : label}
            aria-label={label}
            className={({ isActive }) => cn('flex h-12 shrink-0 items-center rounded-2xl font-semibold transition-colors', isActive ? 'bg-ink text-white' : 'hover:bg-wash')}
          >
            <span className="grid size-12 shrink-0 place-items-center"><Icon size={24} strokeWidth={2.3} /></span>
            <span className={cn('pr-4 whitespace-nowrap transition-opacity', !expanded && 'opacity-0')}>{label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
          title={expanded ? undefined : 'Expand sidebar'}
          className="mt-auto flex h-12 shrink-0 items-center rounded-2xl font-semibold hover:bg-wash"
        >
          <span className="grid size-12 shrink-0 place-items-center">{expanded ? <PanelLeftClose size={22} /> : <PanelLeftOpen size={22} />}</span>
          <span className={cn('whitespace-nowrap transition-opacity', !expanded && 'opacity-0')}>Collapse</span>
        </button>
      </nav>
    </motion.aside>
  );
}

/** Phone navigation. */
export function BottomNav() {
  const { isAuthenticated } = useOwner();
  const items = isAuthenticated
    ? [
        { to: '/', label: 'Home', icon: House },
        { to: '/explore', label: 'Explore', icon: Compass },
        { to: '/create', label: 'Create', icon: Plus },
        { to: '/saved', label: 'Saved', icon: Bookmark },
        { to: '/profile', label: 'Profile', icon: User },
      ]
    : [
        { to: '/', label: 'Home', icon: House },
        { to: '/explore', label: 'Explore', icon: Compass },
        { to: '/login', label: 'Log in', icon: User },
      ];

  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 flex justify-around border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          aria-label={label}
          className={({ isActive }) => cn('grid h-14 min-w-14 place-items-center', isActive ? 'text-ink' : 'text-muted')}
        >
          {({ isActive }) => <Icon size={26} strokeWidth={isActive ? 2.8 : 2} />}
        </NavLink>
      ))}
    </nav>
  );
}
