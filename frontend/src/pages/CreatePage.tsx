import { Navigate, useNavigate } from 'react-router';
import { Button } from '@/components/Button';
import { ProjectForm } from '@/components/ProjectForm';
import { Spinner } from '@/components/States';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { useDocumentTitle } from '@/hooks';

export function CreatePage() {
  useDocumentTitle('Create Pin');
  const { isAuthenticated, ready } = useOwner();
  const navigate = useNavigate();
  const toast = useToast();

  if (!ready) return <Spinner />;
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: '/create' }} replace />;
  }

  return (
    <ProjectForm
      onSaved={(saved) => {
        toast('Your Pin was published', { image: saved.image.url });
        navigate(`/pin/${saved.id}`, { replace: true });
      }}
      renderActions={({ busy }) => (
        <div className="sticky top-16 z-20 flex h-16 items-center justify-between border-y border-line bg-white px-4 md:top-20 md:h-20 md:px-6">
          <h1 className="text-xl font-bold">Create Pin</h1>
          <Button type="submit" variant="red" size="lg" disabled={busy}>
            {busy ? 'Publishing…' : 'Publish'}
          </Button>
        </div>
      )}
    />
  );
}
