import { AnimatePresence, motion } from 'framer-motion';
import { Navigate, Route, Routes, matchPath, useLocation } from 'react-router';
import { useScrollRestoration, type PinState } from '@/hooks';
import { AppLayout } from '@/layouts/AppLayout';
import { PinOverlay } from '@/layouts/PinOverlay';
import { AuthPage } from '@/pages/AuthPage';
import { BoardPage } from '@/pages/BoardPage';
import { CategoryPage } from '@/pages/CategoryPage';
import { CreatePage } from '@/pages/CreatePage';
import { ExplorePage } from '@/pages/ExplorePage';
import { HomePage } from '@/pages/HomePage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { PinPage } from '@/pages/PinPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { SavedPage } from '@/pages/SavedPage';
import { SearchPage } from '@/pages/SearchPage';

export function App() {
  const location = useLocation();
  const pin = matchPath('/pin/:id', location.pathname);
  const background = pin ? (location.state as PinState | null)?.background : undefined;
  const page = background ?? location;
  useScrollRestoration(page);
  // Tabs inside a page shouldn't replay the page transition.
  const pageKey = page.pathname.startsWith('/profile')
    ? '/profile'
    : page.pathname.startsWith('/user/')
      ? `/user/${page.pathname.split('/')[2] ?? ''}`
      : page.pathname;

  return (
    <AppLayout
      immersive={!!pin && !background}
      overlay={(left) => <AnimatePresence>{pin && background && <PinOverlay key="pin" id={pin.params.id!} left={left} />}</AnimatePresence>}
    >
      <motion.div key={pageKey} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }} inert={!!background}>
        <Routes location={page}>
          <Route path="/" element={<HomePage />} />
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="/explore/:category" element={<CategoryPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/pin/:id" element={<PinPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/profile/:tab" element={<ProfilePage />} />
          <Route path="/user/:username" element={<ProfilePage />} />
          <Route path="/user/:username/:tab" element={<ProfilePage />} />
          <Route path="/saved" element={<SavedPage />} />
          <Route path="/board/:id" element={<BoardPage />} />
          <Route path="/create" element={<CreatePage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route path="/forgot-password" element={<AuthPage mode="forgot" />} />
          <Route path="/home" element={<Navigate to="/" replace />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </motion.div>
    </AppLayout>
  );
}
