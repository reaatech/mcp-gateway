---
"@reaatech/mcp-gateway-core": major
"@reaatech/mcp-gateway-auth": major
"@reaatech/mcp-gateway-rate-limit": major
"@reaatech/mcp-gateway-cache": major
"@reaatech/mcp-gateway-allowlist": major
"@reaatech/mcp-gateway-validation": major
"@reaatech/mcp-gateway-fanout": major
"@reaatech/mcp-gateway-audit": major
"@reaatech/mcp-gateway-observability": major
"@reaatech/mcp-gateway-gateway": major
---

Modernize all packages to Node 22.18+, pnpm 12.30.1, TypeScript 7, Vitest 5, and current runtime dependencies. Standardize CI, CodeQL, Trivy, packed-package verification, OIDC npm publishing with provenance, and GitHub Packages mirroring.

Prevent upstream SSRF through comprehensive address filtering, DNS-pinned requests, and validated POST-preserving redirects. Isolate OAuth introspection caches by tenant and endpoint, cap cache lifetime at token expiration, and make the authenticated tenant authoritative over tenant headers.
