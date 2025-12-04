/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Use static export for production builds
  output: process.env.NODE_ENV === 'production' ? 'export' : undefined,
  // Only use custom distDir in production, use default .next in development
  distDir: process.env.NODE_ENV === 'production' ? 'out' : '.next',
  // Proxy API requests to NestJS backend (development only)
  async rewrites() {
    // Only use rewrites in development (not available with static export)
    if (process.env.NODE_ENV === 'development') {
      return [
        {
          source: '/api/:path*',
          destination: 'http://localhost:3000/api/:path*',
        },
      ];
    }
    return [];
  },
  // Disable image optimization for static export
  images: {
    unoptimized: true,
  },
  // Explicitly expose environment variables to the client
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  },
};

export default nextConfig;

