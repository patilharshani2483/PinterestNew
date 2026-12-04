import { mediaUrl } from '@/services/api';
import type { Profile } from '@/types';

export function Avatar({ profile, size }: { profile: Pick<Profile, 'name' | 'avatarUrl'> | undefined; size: number }) {
  const style = { width: size, height: size, fontSize: size * 0.42 };
  if (profile?.avatarUrl) {
    return <img src={mediaUrl(profile.avatarUrl)} alt="" width={size} height={size} style={style} className="shrink-0 rounded-full bg-fill object-cover" />;
  }
  return (
    <span style={style} className="grid shrink-0 place-items-center rounded-full bg-fill-hover font-semibold" aria-hidden>
      {profile?.name?.[0]?.toUpperCase() ?? ''}
    </span>
  );
}
