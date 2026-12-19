import { lookup as dnsLookup } from 'node:dns';
import { resolveUpstreamUrl } from '@reaatech/mcp-gateway-core';
import { Agent } from 'undici';
import type {
  JsonRpcRequest,
  JsonRpcResponse,
  UpstreamCallResponse,
  UpstreamConfig,
} from './types.js';

let requestIdCounter = 0;

export function createJsonRpcRequest(
  method: string,
  params?: unknown,
  id?: string | number,
): JsonRpcRequest {
  return {
    jsonrpc: '2.0',
    id: id ?? ++requestIdCounter,
    method,
    params,
  };
}

async function sendPinnedRequest(
  initialUrl: string,
  request: JsonRpcRequest,
  signal: AbortSignal,
): Promise<{ response: Response; data?: JsonRpcResponse }> {
  let currentUrl = initialUrl;

  for (let redirects = 0; redirects <= 5; redirects++) {
    const safe = await resolveUpstreamUrl(currentUrl);
    const originalHost = new URL(currentUrl).hostname.replace(/^\[|\]$/g, '');
    const dispatcher = new Agent({
      connect: {
        lookup: (hostname, options, callback) => {
          const normalized = hostname.replace(/^\[|\]$/g, '');
          if (normalized === originalHost) {
            callback(null, safe.resolvedIp, safe.family);
            return;
          }
          dnsLookup(hostname, options, callback);
        },
      },
    });

    try {
      const response = await fetch(currentUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
        signal,
        redirect: 'manual',
        dispatcher,
      } as RequestInit & { dispatcher: Agent });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        await response.body?.cancel();
        if (!location) return { response };
        if (response.status !== 307 && response.status !== 308) {
          throw new Error('Upstream redirects must preserve the POST method');
        }
        if (redirects === 5) throw new Error('Too many upstream redirects');
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      const data = response.ok ? ((await response.json()) as JsonRpcResponse) : undefined;
      return { response, data };
    } finally {
      await dispatcher.close();
    }
  }

  throw new Error('Too many upstream redirects');
}

export async function sendUpstreamRequest(
  config: UpstreamConfig,
  request: JsonRpcRequest,
): Promise<UpstreamCallResponse> {
  const startTime = Date.now();
  const timeout = config.timeoutMs ?? 30000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    let baseUrl = config.url;
    while (baseUrl.endsWith('/')) baseUrl = baseUrl.slice(0, -1);
    const endpoint = `${baseUrl}/mcp`;
    const { response, data } = await sendPinnedRequest(endpoint, request, controller.signal);

    if (!response.ok) {
      const error = `HTTP ${response.status}: ${response.statusText}`;
      return {
        upstream: config.name,
        response: {
          jsonrpc: '2.0',
          id: request.id,
          error: { code: -32000, message: error },
        },
        durationMs: Date.now() - startTime,
        success: false,
        error,
      };
    }

    if (!data) throw new Error('Upstream returned an empty response');
    return {
      upstream: config.name,
      response: data,
      durationMs: Date.now() - startTime,
      success: !data.error,
    };
  } catch (error) {
    const isAbort =
      error instanceof Error &&
      (error.name === 'AbortError' ||
        error.message === 'The operation was aborted.' ||
        error.message === 'The operation was aborted');
    const message = isAbort
      ? 'Request timeout'
      : error instanceof Error
        ? error.message
        : 'Unknown error';

    return {
      upstream: config.name,
      response: {
        jsonrpc: '2.0',
        id: request.id,
        error: { code: -32000, message },
      },
      durationMs: Date.now() - startTime,
      success: false,
      error: message,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
