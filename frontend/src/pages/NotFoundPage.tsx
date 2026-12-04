import { Link } from 'react-router';
import { buttonClass } from '@/components/Button';
import { EmptyState } from '@/components/States';
import { useDocumentTitle } from '@/hooks';

export function NotFoundPage() {
  useDocumentTitle('Not found');
  return (
    <EmptyState title="We couldn't find that page" text="The link may be broken, or the page may have been removed.">
      <Link to="/" className={buttonClass('red', 'lg')}>Go to home</Link>
      <Link to="/explore" className={buttonClass('gray', 'lg')}>Explore</Link>
    </EmptyState>
  );
}
