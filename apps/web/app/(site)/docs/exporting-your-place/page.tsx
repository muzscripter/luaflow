import type { Metadata } from 'next';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Exporting your place' };

export default function ExportingPage() {
  return (
    <>
      <PageHeader
        eyebrow="Guides"
        title="Exporting your place"
        lead="Roblox does not offer an API that returns a place’s scripts, so code reviews run on an export you choose to share."
      />
      <Prose className="mt-10">
        <h2>From Roblox Studio</h2>
        <ol>
          <li>Open the place in Studio.</li>
          <li>
            Choose <strong>File → Save to File As…</strong>
          </li>
          <li>
            In the file type list choose the XML place format, <code>.rbxlx</code>.
          </li>
          <li>Upload the saved file to your experience in shipLua.</li>
        </ol>
        <Callout title="Binary .rbxl files are not supported yet" tone="warn">
          The binary format is detected and rejected with a clear message. Save a copy as{' '}
          <code>.rbxlx</code> instead; Studio opens both formats.
        </Callout>
        <p>
          To audit part of a place, select the instances in the Explorer, right-click and choose{' '}
          <strong>Save to File…</strong>, then pick the XML model format, <code>.rbxmx</code>.
        </p>

        <h2>From a Rojo project</h2>
        <p>
          Choose <strong>Upload folder</strong> and select the project root. shipLua reads{' '}
          <code>default.project.json</code> to map folders to services, and reads files ending in{' '}
          <code>.lua</code> or <code>.luau</code>. The usual suffixes set the script type:{' '}
          <code>.server.luau</code> is a Script, <code>.client.luau</code> a LocalScript, and
          anything else a ModuleScript. Only source files are sent; other files in the folder stay
          on your computer.
        </p>

        <h2>Limits</h2>
        <ul>
          <li>50 MB per upload.</li>
          <li>
            Up to 250,000 instances and 25,000 scripts per place; up to 5,000 files per folder
            upload.
          </li>
          <li>
            Individual scripts larger than 2 MB are listed but not analyzed, and the report says so.
          </li>
        </ul>
      </Prose>
    </>
  );
}
