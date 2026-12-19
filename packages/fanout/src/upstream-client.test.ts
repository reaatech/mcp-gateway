import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JsonRpcRequest } from './types.js';
import { createJsonRpcRequest, sendUpstreamRequest } from './upstream-client.js';

const mocks = vi.hoisted(() => ({
  resolveUpstreamUrl: vi.fn(),
  close: vi.fn(),
}));

vi.mock('@reaatech/mcp-gateway-core', () => ({
  resolveUpstreamUrl: mocks.resolveUpstreamUrl,
}));

vi.mock('undici', () => ({
  Agent: vi.fn(function MockAgent(options: unknown) {
    return { options, close: mocks.close };
  }),
}));

const request: JsonRpcRequest = { jsonrpc: '2.0', id: 1, method: 'ping' };
const config = { name: 'primary', url: 'https://public.example.com', timeoutMs: 1000 };

function response(status: number, body?: unknown, headers = new Headers()) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Redirect',
    headers,
    body: { cancel: vi.fn().mockResolvedValue(undefined) },
    json: vi.fn().mockResolvedValue(body),
  } as unknown as Response;
}

describe('sendUpstreamRequest', () => {
  beforeEach(() => {
    mocks.resolveUpstreamUrl.mockReset();
    mocks.close.mockReset().mockResolvedValue(undefined);
    mocks.resolveUpstreamUrl.mockResolvedValue({ resolvedIp: '93.184.216.34', family: 4 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('pins the connection lookup to the validated address', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(response(200, { jsonrpc: '2.0', id: 1, result: { ok: true } }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await sendUpstreamRequest(config, request);
    expect(result.success).toBe(true);
    expect(mocks.resolveUpstreamUrl).toHaveBeenCalledWith('https://public.example.com/mcp');

    const init = fetchMock.mock.calls[0]?.[1] as {
      dispatcher: {
        options: {
          connect: {
            lookup: (
              hostname: string,
              options: Record<string, never>,
              callback: (error: Error | null, address: string, family: number) => void,
            ) => void;
          };
        };
      };
    };
    const lookup = vi.fn();
    init.dispatcher.options.connect.lookup('public.example.com', {}, lookup);
    expect(lookup).toHaveBeenCalledWith(null, '93.184.216.34', 4);
    expect(mocks.close).toHaveBeenCalled();
  });

  it('revalidates and pins every 307/308 redirect', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        response(307, undefined, new Headers({ location: 'https://other.example.com/mcp' })),
      )
      .mockResolvedValueOnce(response(200, { jsonrpc: '2.0', id: 1, result: 'ok' }));
    vi.stubGlobal('fetch', fetchMock);
    mocks.resolveUpstreamUrl
      .mockResolvedValueOnce({ resolvedIp: '93.184.216.34', family: 4 })
      .mockResolvedValueOnce({ resolvedIp: '8.8.8.8', family: 4 });

    const result = await sendUpstreamRequest(config, request);
    expect(result.success).toBe(true);
    expect(mocks.resolveUpstreamUrl).toHaveBeenNthCalledWith(2, 'https://other.example.com/mcp');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('blocks a redirect whose target fails address validation', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        response(307, undefined, new Headers({ location: 'https://internal.example.com/mcp' })),
      );
    vi.stubGlobal('fetch', fetchMock);
    mocks.resolveUpstreamUrl
      .mockResolvedValueOnce({ resolvedIp: '93.184.216.34', family: 4 })
      .mockRejectedValueOnce(new Error('SSRF protection: private address'));

    const result = await sendUpstreamRequest(config, request);
    expect(result.success).toBe(false);
    expect(result.error).toContain('SSRF protection');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects redirects that would change the POST method', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          response(302, undefined, new Headers({ location: 'https://other.example.com/mcp' })),
        ),
    );

    const result = await sendUpstreamRequest(config, request);
    expect(result.success).toBe(false);
    expect(result.error).toContain('preserve the POST method');
  });

  it('normalizes long trailing-slash sequences without backtracking', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(response(200, { jsonrpc: '2.0', id: 1, result: { ok: true } }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await sendUpstreamRequest(
      { ...config, url: `https://public.example.com${'/'.repeat(50_000)}` },
      request,
    );

    expect(result.success).toBe(true);
    expect(mocks.resolveUpstreamUrl).toHaveBeenCalledWith('https://public.example.com/mcp');
  });

  it('creates incrementing JSON-RPC request IDs', () => {
    const first = createJsonRpcRequest('ping');
    const second = createJsonRpcRequest('ping');
    expect(Number(second.id)).toBe(Number(first.id) + 1);
  });
});
