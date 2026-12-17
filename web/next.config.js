/** @type {import('next').NextConfig} */
// The passkey prototype is only bundled when explicitly enabled.
const labEnabled = process.env.NEXT_PUBLIC_PASSKEY_LAB === "1";

const nextConfig = {
  reactStrictMode: true,
  turbopack: {
    resolveAlias: {
      "@app/lab/passkey-lab": labEnabled
        ? "./src/lab/passkey-lab.ts"
        : "./src/lab/passkey-lab.stub.tsx",
    },
  },
  output: "export",
  images: {
    unoptimized: true,
  },
  compiler: {
    removeConsole: process.env.NODE_ENV === "production",
  },
};

module.exports = nextConfig;
