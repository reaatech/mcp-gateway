import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { isIP } from 'node:net';
import { URL } from 'node:url';
import ipaddr from 'ipaddr.js';
import type { UpstreamServer } from '../types/schemas.js';
import { getTenant, listTenants } from './tenant-loader.js';

export interface UpstreamServerWithHealth extends UpstreamServer {
  healthy?: boolean;
}

export interface UrlValidationResult {
  valid: boolean;
  reason?: string;
}

export interface ValidationResult {
  name: string;
  valid: boolean;
  reason?: string;
}

export interface AllUpstreamsResult {
  tenantId: string;
  name: string;
  valid: boolean;
  reason?: string;
}

export interface SafeUpstreamUrl {
  resolvedIp: string;
  family: 4 | 6;
}

const DNS_RESOLVE_TIMEOUT_MS = 2000;

function isBlockedIp(ip: string): boolean {
  try {
    let address = ipaddr.parse(ip);
    if (address instanceof ipaddr.IPv6 && address.isIPv4MappedAddress()) {
      address = address.toIPv4Address();
    }
    return [
      'unspecified',
      'broadcast',
      'multicast',
      'linkLocal',
      'loopback',
      'private',
      'reserved',
      'carrierGradeNat',
      'uniqueLocal',
    ].includes(address.range());
  } catch {
    return true;
  }
}

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/\.$/, '');
  return (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    /^10\./.test(normalized) ||
    /^127\./.test(normalized) ||
    /^169\.254\./.test(normalized) ||
    /^192\.168\./.test(normalized) ||
    /^0\./.test(normalized) ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(normalized)
  );
}

function parseHttpUrl(urlString: string): URL {
  const url = new URL(urlString);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Invalid protocol: ${url.protocol}. Only http/https allowed.`);
  }
  if (url.username || url.password) {
    throw new Error('URL credentials are not allowed');
  }
  return url;
}

function resolveAll(hostname: string): Promise<LookupAddress[]> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      callback();
    };
    const timeoutId = setTimeout(() => {
      finish(() => reject(new Error(`DNS resolution timeout for ${hostname}`)));
    }, DNS_RESOLVE_TIMEOUT_MS);

    dnsLookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
      finish(() => {
        if (error) {
          reject(new Error(`DNS resolution failed for ${hostname}`));
          return;
        }
        const records = Array.isArray(addresses)
          ? addresses
          : [{ address: addresses as unknown as string, family: 4 }];
        if (records.length === 0) {
          reject(new Error(`DNS resolution failed for ${hostname}`));
          return;
        }
        resolve(records);
      });
    });
  });
}

export async function resolveUpstreamUrl(urlString: string): Promise<SafeUpstreamUrl> {
  const url = parseHttpUrl(urlString);
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (isBlockedHostname(hostname)) {
    throw new Error(
      `SSRF protection: Upstream URL cannot point to localhost or private IP ranges (${hostname})`,
    );
  }
  const records: LookupAddress[] = isIP(hostname)
    ? [{ address: hostname, family: hostname.includes(':') ? 6 : 4 }]
    : await resolveAll(hostname);

  for (const { address } of records) {
    if (isBlockedIp(address)) {
      throw new Error(`SSRF protection: ${hostname} resolves to private IP ${address}`);
    }
  }

  const first = records[0];
  if (!first) throw new Error(`DNS resolution failed for ${hostname}`);
  return { resolvedIp: first.address, family: first.family === 6 ? 6 : 4 };
}

export function validateUpstreamUrl(urlString: string): UrlValidationResult {
  try {
    const url = parseHttpUrl(urlString);
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    if (isBlockedHostname(hostname) || (isIP(hostname) && isBlockedIp(hostname))) {
      return {
        valid: false,
        reason: `SSRF protection: Upstream URL cannot point to localhost or private IP ranges (${hostname})`,
      };
    }
    return { valid: true };
  } catch (error) {
    return {
      valid: false,
      reason: error instanceof Error ? error.message : `Invalid URL: ${urlString}`,
    };
  }
}

export async function validateUpstreamUrlAsync(urlString: string): Promise<UrlValidationResult> {
  try {
    await resolveUpstreamUrl(urlString);
    return { valid: true };
  } catch (error) {
    return {
      valid: false,
      reason: error instanceof Error ? error.message : `Invalid URL: ${urlString}`,
    };
  }
}

export function getUpstreams(tenantId: string): UpstreamServerWithHealth[] {
  const tenant = getTenant(tenantId);
  if (!tenant) return [];
  return tenant.upstreams.map((upstream) => ({ ...upstream }));
}

export function getHealthyUpstreams(tenantId: string): UpstreamServerWithHealth[] {
  return getUpstreams(tenantId).filter((upstream) => upstream.healthy !== false);
}

export function markUpstreamHealthy(
  tenantId: string,
  upstreamName: string,
  healthy: boolean,
): void {
  const tenant = getTenant(tenantId);
  if (!tenant) return;
  const upstream = tenant.upstreams.find((candidate) => candidate.name === upstreamName);
  if (upstream) (upstream as UpstreamServerWithHealth).healthy = healthy;
}

export function validateTenantUpstreams(tenantId: string): ValidationResult[] {
  return getUpstreams(tenantId).map((upstream) => {
    const validation = validateUpstreamUrl(upstream.url);
    const result: ValidationResult = { name: upstream.name, valid: validation.valid };
    if (validation.reason !== undefined) result.reason = validation.reason;
    return result;
  });
}

export function validateAllUpstreams(): AllUpstreamsResult[] {
  const results: AllUpstreamsResult[] = [];
  for (const tenant of listTenants()) {
    for (const validation of validateTenantUpstreams(tenant.tenantId)) {
      const entry: AllUpstreamsResult = {
        tenantId: tenant.tenantId,
        name: validation.name,
        valid: validation.valid,
      };
      if (validation.reason !== undefined) entry.reason = validation.reason;
      results.push(entry);
    }
  }
  return results;
}

export function getUpstreamByName(
  tenantId: string,
  upstreamName: string,
): UpstreamServerWithHealth | undefined {
  return getUpstreams(tenantId).find((upstream) => upstream.name === upstreamName);
}

export function getWeightedUpstreams(tenantId: string): UpstreamServerWithHealth[] {
  return getHealthyUpstreams(tenantId).sort((a, b) => (b.weight || 0) - (a.weight || 0));
}
