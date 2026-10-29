import { ImageResponse } from 'next/og';
import { OG_SIZE, PREVIEW_PAGES, previewPage } from '@/lib/page-meta';

// One preview image per page kind, rendered at build time. Unknown slugs are 404s.
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(PREVIEW_PAGES).map((slug) => ({ slug }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const page = previewPage((await params).slug);
  if (!page) return new Response('Not found', { status: 404 });
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background: '#09090b',
        padding: '72px',
        color: '#f4f4f5',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{ width: 36, height: 36, borderRadius: 10, background: '#2f5bff' }} />
        <div style={{ fontSize: 28, letterSpacing: -0.5 }}>shipLua</div>
        <div style={{ fontSize: 24, color: '#71717a', marginLeft: 8 }}>{page.kicker}</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 900 }}>
        <div style={{ fontSize: 72, lineHeight: 1.05, letterSpacing: -2, fontWeight: 650 }}>
          {page.title}
        </div>
        <div style={{ fontSize: 28, lineHeight: 1.4, color: '#a1a1aa' }}>{page.description}</div>
      </div>
    </div>,
    { ...OG_SIZE },
  );
}
