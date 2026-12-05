import type { Metadata } from 'next';
import { LoginClient } from '@/components/LoginClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sign in',
  description:
    'Sign in with your Nothing Account to sync Essential Space notes, screenshots, voice memos, events, and tasks across phone and desktop.',
  alternates: {
    canonical: '/login',
  },
};

export default function LoginPage() {
  const allowAltAuth = process.env.ALLOW_DEMO_LOGIN === 'true';
  return <LoginClient allowAltAuth={allowAltAuth} />;
}
