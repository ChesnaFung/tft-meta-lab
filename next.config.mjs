/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverComponentsExternalPackages: ["sql.js"],
    outputFileTracingIncludes: {
      "/": [
        "./node_modules/sql.js/dist/sql-wasm.wasm",
        "./data/tft_meta.db",
        "./data/raw/i18n_lookup.json",
        "./data/mock/mock_snapshots.json",
        "./data/patch_notes/**/*",
      ],
      "/api/**/*": [
        "./node_modules/sql.js/dist/sql-wasm.wasm",
        "./data/tft_meta.db",
        "./data/raw/i18n_lookup.json",
        "./data/mock/mock_snapshots.json",
        "./data/patch_notes/**/*",
      ],
    },
  },
};

export default nextConfig;
