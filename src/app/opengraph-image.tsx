import { ImageResponse } from 'next/og';

export const alt = 'Essential Space Web — Companion for Nothing OS';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

const DOT_MATRIX_DOTS: Array<{ x: number; y: number; r: number; fill: string }> = (() => {
  const dots: Array<{ x: number; y: number; r: number; fill: string }> = [
    { x: 50, y: 50, r: 4.5, fill: '#F4F4F4' },
  ];
  const rings = [
    { count: 8, radius: 14, r: 3.1, fill: '#F4F4F4', redIdx: -1 },
    { count: 14, radius: 26, r: 2.5, fill: '#C8C8CC', redIdx: -1 },
    { count: 20, radius: 38, r: 2.0, fill: '#8E8E93', redIdx: 2 },
  ];
  for (const ring of rings) {
    for (let i = 0; i < ring.count; i++) {
      const angle = (i / ring.count) * Math.PI * 2 - Math.PI / 2;
      dots.push({
        x: Math.round((50 + Math.cos(angle) * ring.radius) * 10) / 10,
        y: Math.round((50 + Math.sin(angle) * ring.radius) * 10) / 10,
        r: i === ring.redIdx ? 3.1 : ring.r,
        fill: i === ring.redIdx ? '#E5252A' : ring.fill,
      });
    }
  }
  return dots;
})();

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#000000',
          color: '#F4F4F4',
          padding: '56px 64px',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
            <svg width="68" height="68" viewBox="0 0 100 100">
              {DOT_MATRIX_DOTS.map((d, idx) => (
                <circle key={idx} cx={d.x} cy={d.y} r={d.r} fill={d.fill} />
              ))}
            </svg>
            <span
              style={{
                fontSize: '20px',
                letterSpacing: '0.26em',
                color: '#8E8E93',
                textTransform: 'uppercase',
              }}
            >
              NOTHING OS COMPANION
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              backgroundColor: '#1C1C1E',
              borderRadius: '999px',
              padding: '10px 22px',
              fontSize: '18px',
              color: '#F4F4F4',
            }}
          >
            <div
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '999px',
                backgroundColor: '#E5252A',
              }}
            />
            <span>ESSENTIAL SPACE WEB</span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '960px' }}>
          <div
            style={{
              fontSize: '70px',
              lineHeight: 1.08,
              letterSpacing: '-0.02em',
              fontWeight: 500,
              color: '#F4F4F4',
            }}
          >
            Your Essential Space, on every screen.
          </div>
          <div
            style={{
              fontSize: '28px',
              lineHeight: 1.4,
              color: '#A1A1A6',
            }}
          >
            Two-way Nothing Cloud sync for notes, screenshots, voice memos, tasks, and collections
            with offline-first IndexedDB speed.
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          {['Offline-First Sync', 'Voice Waveforms & Transcripts', 'Events & Tasks', 'Apache 2.0'].map(
            (badge) => (
              <div
                key={badge}
                style={{
                  display: 'flex',
                  backgroundColor: '#1C1C1E',
                  border: '1px solid #2C2C2E',
                  borderRadius: '999px',
                  padding: '10px 20px',
                  fontSize: '18px',
                  color: '#E2E2E2',
                }}
              >
                {badge}
              </div>
            )
          )}
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
