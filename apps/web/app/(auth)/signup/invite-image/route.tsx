import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

export async function GET() {
  const font = await readFile(
    join(process.cwd(), 'node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf'),
  );
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        background: '#09090b',
        color: '#f4f4f5',
        padding: 90,
        fontFamily: 'Geist',
      }}
    >
      <div style={{ display: 'flex', color: '#93a4f4', fontSize: 28 }}>
        shipLua · Roblox studio operations
      </div>
      <div style={{ display: 'flex', fontSize: 68, marginTop: 36, letterSpacing: -3 }}>
        You're invited to shipLua
      </div>
      <div style={{ display: 'flex', color: '#a1a1aa', fontSize: 30, marginTop: 24 }}>
        Game data. Clear insights. One workspace.
      </div>
      <div
        style={{ display: 'flex', background: '#2f5bff', width: 80, height: 4, marginTop: 48 }}
      />
    </div>,
    {
      width: 1200,
      height: 630,
      fonts: [{ name: 'Geist', data: font, weight: 400, style: 'normal' }],
    },
  );
}
