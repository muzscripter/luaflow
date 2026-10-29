'use client';

import { PageBody, PageHeader } from '@/components/app/page-header';
import { PluginDownload } from '@/components/app/plugin-download';

export default function DownloadPage() {
  return (
    <>
      <PageHeader
        title="Download the Studio plugin"
        description="Check scripts and ask the assistant from a panel inside Roblox Studio."
        width="narrow"
      />
      <PageBody width="narrow">
        <PluginDownload />
      </PageBody>
    </>
  );
}
