import { Navigate } from 'react-router';
import { SavedLibrary } from '@/components/SavedLibrary';
import { Spinner } from '@/components/States';
import { useOwner } from '@/context/OwnerContext';
import { useDocumentTitle } from '@/hooks';

export function SavedPage() {
  useDocumentTitle('Saved');
  const { isAuthenticated, ready } = useOwner();
  if (!ready) return <Spinner />;
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: '/saved' }} replace />;
  return (
    <>
      <h1 className="px-4 pt-4 pb-6 text-3xl font-bold md:px-6">Your saves</h1>
      <SavedLibrary />
    </>
  );
}
