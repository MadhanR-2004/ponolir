import type { NextConfig } from 'next';

const api = process.env.PONOLIR_API_URL ?? 'http://127.0.0.1:8000';
const media = new URL(process.env.PONOLIR_MEDIA_BASE_URL ?? 'http://localhost:8000/local-media');
const local = ['localhost', '127.0.0.1'].includes(media.hostname);

const config: NextConfig = {
  poweredByHeader: false,
  output: process.env.PONOLIR_STANDALONE ? 'standalone' : undefined, // only for the Dockerfile
  // The browser talks to the API on the website's own address, so the sign-in cookie simply works.
  rewrites: async () => [{ source: '/api/v1/:path*', destination: `${api}/api/v1/:path*` }],
  images: {
    remotePatterns: [
      {
        protocol: media.protocol === 'https:' ? 'https' : 'http',
        hostname: media.hostname,
        port: media.port,
        pathname: `${media.pathname.replace(/\/$/, '')}/**`,
      },
    ],
    dangerouslyAllowLocalIP: local, // photos from the local folder, on a developer's computer only
  },
};

export default config;
