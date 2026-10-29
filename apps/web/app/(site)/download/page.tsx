import type { Metadata } from 'next';
import { PluginDownload } from '@/components/app/plugin-download';
import { PageHeader } from '@/components/site/prose';

export const metadata: Metadata = {
  title: 'Download the Studio plugin',
  description: 'Get the shipLua plugin for Roblox Studio and connect it in three steps.',
};

export default function DownloadPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Download"
        title="Download the Studio plugin"
        lead="Check scripts and ask the assistant from a panel inside Roblox Studio."
      />
      <div className="mt-12 max-w-2xl">
        <PluginDownload />
      </div>
    </div>
  );
}
