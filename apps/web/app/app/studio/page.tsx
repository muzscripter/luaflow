import { Suspense } from 'react';
import { FullPageLoading } from '@/components/app/auth-gate';
import { ConnectStudio } from './connect-studio';

export const metadata = { title: 'Connect Roblox Studio' };

export default function ConnectStudioPage() {
  return (
    <Suspense fallback={<FullPageLoading />}>
      <ConnectStudio />
    </Suspense>
  );
}
