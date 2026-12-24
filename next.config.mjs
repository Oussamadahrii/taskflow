/** @type {import('next').NextConfig} */
const nextConfig = {
  // Builds a minimal server in .next/standalone with only the files it needs,
  // which keeps the Docker image small. Vercel ignores this option.
  output: "standalone",
  // Pins the project root: a stray lockfile in a parent folder would otherwise
  // be taken as the root and change the layout of .next/standalone.
  outputFileTracingRoot: import.meta.dirname,
};

export default nextConfig;
