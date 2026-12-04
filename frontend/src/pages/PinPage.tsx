import { Link, useNavigate, useParams } from 'react-router';
import { PinDetail } from '@/components/PinDetail';
import { buttonClass } from '@/components/Button';
import { EmptyState, ErrorState, Spinner } from '@/components/States';
import { useDocumentTitle, useQuery } from '@/hooks';
import { api, ApiRequestError } from '@/services/api';

/** Shared by the direct URL and the overlay. */
export function PinView({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, error, retry } = useQuery(`project:${id}`, () => api.project(id));
  useDocumentTitle(data?.title);
  if (data) return <PinDetail project={data} onBack={onBack} />;
  if (error instanceof ApiRequestError && error.status === 404) {
    return (
      <EmptyState title="This Pin is gone" text="It may have been deleted, or the link might be wrong.">
        <Link to="/" className={buttonClass('red', 'lg')}>Go to home</Link>
      </EmptyState>
    );
  }
  if (error) return <ErrorState error={error} onRetry={retry} />;
  return <Spinner />;
}

export function PinPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  return (
    <div className="md:[--pin-top:80px]">
      <PinView id={id} onBack={() => ((history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate('/'))} />
    </div>
  );
}
