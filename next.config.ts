import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // El logo va incrustado en los correos: que llegue al servidor desplegado.
  outputFileTracingIncludes: {
    "/**": ["./public/logo.jpg"],
  },
};

export default nextConfig;
