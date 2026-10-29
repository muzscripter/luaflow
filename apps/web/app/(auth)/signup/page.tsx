import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignupForm } from './signup-form';

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string }>;
}): Promise<Metadata> {
  const invited = Boolean((await searchParams).invite);
  const title = invited ? "You're invited to shipLua" : 'Create an account';
  const description = invited
    ? 'Your invitation to a workspace for Roblox game data, insights and studio operations.'
    : 'Create your shipLua account.';
  // Never echo the invitation token into metadata, image URLs or the canonical URL.
  return {
    title,
    description,
    alternates: { canonical: 'https://shiplua.com/signup' },
    openGraph: {
      title,
      description,
      url: 'https://shiplua.com/signup',
      images: [
        {
          url: invited
            ? 'https://shiplua.com/signup/invite-image'
            : 'https://shiplua.com/opengraph-image',
          width: 1200,
          height: 630,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [
        invited ? 'https://shiplua.com/signup/invite-image' : 'https://shiplua.com/opengraph-image',
      ],
    },
  };
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}
