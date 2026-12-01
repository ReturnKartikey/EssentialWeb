import { LoginClient } from '@/components/LoginClient';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  const allowAltAuth = process.env.ALLOW_DEMO_LOGIN === 'true';
  return <LoginClient allowAltAuth={allowAltAuth} />;
}
