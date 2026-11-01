import Link from 'next/link';
import type { Metadata } from 'next';
import { PluginDownload } from '@/components/app/plugin-download';
import { PageHeader } from '@/components/site/prose';

export const metadata: Metadata = {
  title: 'Download the Studio plugin',
  description: 'Get the shipLua plugin for Roblox Studio and connect it in three steps.',
};

export default function DownloadPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Download"
        title="Download the Studio plugin"
        lead="Check scripts and ask the assistant from a panel inside Roblox Studio."
      />
      <div className="mt-12">
        <PluginDownload />
      </div>
      <p className="mt-10 text-sm text-fg-2">
        Prefer a terminal or your own AI tool? The shipLua CLI is an optional second way in.{' '}
        <Link className="text-fg underline underline-offset-4" href="/install">
          Compare the two and see what each needs
        </Link>
        .
      </p>
    </div>
  );
}
