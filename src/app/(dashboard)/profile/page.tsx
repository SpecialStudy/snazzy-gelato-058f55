import type { Metadata } from 'next';
import { requireAuth } from '@/lib/auth/guards';
import { ProfileView } from '@/components/settings/settings-view';

export const metadata: Metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const ctx = await requireAuth();
  return <ProfileView profile={ctx.profile} />;
}
