import { ImageResponse } from 'next/og';

export const alt = 'shipLua — Analytics and live ops for Roblox games';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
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
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: '#2f5bff',
          }}
        />
        <div style={{ fontSize: 28, letterSpacing: -0.5 }}>shipLua</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 860 }}>
        <div style={{ fontSize: 68, lineHeight: 1.05, letterSpacing: -2, fontWeight: 650 }}>
          Analytics and live ops for Roblox games
        </div>
        <div style={{ fontSize: 28, lineHeight: 1.4, color: '#a1a1aa' }}>
          Players, updates and AI agents in one workspace. Every change waits for you.
        </div>
      </div>
    </div>,
    { ...size },
  );
}
