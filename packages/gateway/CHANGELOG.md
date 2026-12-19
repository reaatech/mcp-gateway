# @reaatech/mcp-gateway-gateway

## 2.0.1

### Patch Changes

- [#115](https://github.com/reaatech/mcp-gateway/pull/115) [`9d06b8b`](https://github.com/reaatech/mcp-gateway/commit/9d06b8bf7565bd887f2c43ad26dfaedb2f7bd487) Thanks [@reaatech](https://github.com/reaatech)! - Harden pre-authentication rate limiting, configuration logging, schema validation, and upstream URL normalization.
- Updated dependencies [[`9d06b8b`](https://github.com/reaatech/mcp-gateway/commit/9d06b8bf7565bd887f2c43ad26dfaedb2f7bd487)]:
  - @reaatech/mcp-gateway-allowlist@2.0.1
  - @reaatech/mcp-gateway-audit@2.0.1
  - @reaatech/mcp-gateway-auth@2.0.1
  - @reaatech/mcp-gateway-cache@2.0.1
  - @reaatech/mcp-gateway-core@2.0.1
  - @reaatech/mcp-gateway-fanout@2.0.1
  - @reaatech/mcp-gateway-observability@2.0.1
  - @reaatech/mcp-gateway-rate-limit@2.0.1
  - @reaatech/mcp-gateway-validation@2.0.1

## 2.0.0

### Major Changes

- [#111](https://github.com/reaatech/mcp-gateway/pull/111) [`0e8b40f`](https://github.com/reaatech/mcp-gateway/commit/0e8b40f9f9a1aa326779c84cd0ccf106e5c9c968) Thanks [@reaatech](https://github.com/reaatech)! - Modernize all packages to Node 22.18+, pnpm 12.30.1, TypeScript 7, Vitest 5, and current runtime dependencies. Standardize CI, CodeQL, Trivy, packed-package verification, OIDC npm publishing with provenance, and GitHub Packages mirroring.

  Prevent upstream SSRF through comprehensive address filtering, DNS-pinned requests, and validated POST-preserving redirects. Isolate OAuth introspection caches by tenant and endpoint, cap cache lifetime at token expiration, and make the authenticated tenant authoritative over tenant headers.

### Patch Changes

- Updated dependencies [[`0e8b40f`](https://github.com/reaatech/mcp-gateway/commit/0e8b40f9f9a1aa326779c84cd0ccf106e5c9c968)]:
  - @reaatech/mcp-gateway-core@2.0.0
  - @reaatech/mcp-gateway-auth@2.0.0
  - @reaatech/mcp-gateway-rate-limit@2.0.0
  - @reaatech/mcp-gateway-cache@2.0.0
  - @reaatech/mcp-gateway-allowlist@2.0.0
  - @reaatech/mcp-gateway-validation@2.0.0
  - @reaatech/mcp-gateway-fanout@2.0.0
  - @reaatech/mcp-gateway-audit@2.0.0
  - @reaatech/mcp-gateway-observability@2.0.0

## 1.0.1

### Patch Changes

- Updated dependencies [[`8592332`](https://github.com/reaatech/mcp-gateway/commit/85923328d38f00cc041e972317873dbffa262317), [`ffb6889`](https://github.com/reaatech/mcp-gateway/commit/ffb6889293c5131cedfbf562007205ee51c72e74)]:
  - @reaatech/mcp-gateway-core@1.1.0
  - @reaatech/mcp-gateway-auth@1.1.0
  - @reaatech/mcp-gateway-rate-limit@1.1.0
  - @reaatech/mcp-gateway-allowlist@1.1.0
  - @reaatech/mcp-gateway-audit@1.1.0
  - @reaatech/mcp-gateway-cache@1.1.0
  - @reaatech/mcp-gateway-validation@1.0.1
  - @reaatech/mcp-gateway-fanout@1.0.1
  - @reaatech/mcp-gateway-observability@1.0.1
