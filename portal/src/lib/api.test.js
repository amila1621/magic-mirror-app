import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __test, api, ApiError, onSessionEnd, request, setSession } from './api.js';

function json(status, body, headers = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

const tokens = (n) => ({ access_token: `access-${n}`, refresh_token: `refresh-${n}`, token_type: 'bearer', expires_in: 900 });

let fetchMock;

beforeEach(() => {
  __test.reset();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('session handling', () => {
  it('sends the access token and keeps the refresh token in sessionStorage only', async () => {
    setSession(tokens(1));
    fetchMock.mockResolvedValueOnce(json(200, { ok: true }));

    await request('/me');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/b2b/portal/me');
    expect(init.headers.Authorization).toBe('Bearer access-1');
    expect(window.sessionStorage.getItem('mm_portal_refresh')).toBe('refresh-1');
    expect(window.localStorage.length).toBe(0);
  });

  it('refreshes once on 401 and retries the request', async () => {
    setSession(tokens(1));
    fetchMock
      .mockResolvedValueOnce(json(401, { error: { code: 'portal_auth_invalid', message: 'x' } }))
      .mockResolvedValueOnce(json(200, tokens(2)))
      .mockResolvedValueOnce(json(200, { user: 1 }));

    await expect(request('/me')).resolves.toEqual({ user: 1 });
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/b2b/portal/auth/refresh');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ refresh_token: 'refresh-1' });
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer access-2');
  });

  it('shares one refresh between concurrent 401s', async () => {
    setSession(tokens(1));
    let releaseRefresh;
    fetchMock.mockImplementation((url, init) => {
      if (url.endsWith('/auth/refresh')) {
        return new Promise((resolve) => {
          releaseRefresh = () => resolve(json(200, tokens(2)));
        });
      }
      const auth = init.headers.Authorization;
      return Promise.resolve(auth === 'Bearer access-2' ? json(200, { url }) : json(401, { error: { code: 'portal_auth_invalid', message: 'x' } }));
    });

    const both = Promise.all([request('/a'), request('/b')]);
    await vi.waitFor(() => expect(releaseRefresh).toBeTypeOf('function'));
    releaseRefresh();
    await expect(both).resolves.toHaveLength(2);
    expect(fetchMock.mock.calls.filter(([u]) => u.endsWith('/auth/refresh'))).toHaveLength(1);
  });

  it('ends the session when the refresh is refused', async () => {
    setSession(tokens(1));
    const ended = vi.fn();
    onSessionEnd(ended);
    fetchMock
      .mockResolvedValueOnce(json(401, { error: { code: 'portal_auth_invalid', message: 'x' } }))
      .mockResolvedValueOnce(json(401, { error: { code: 'portal_auth_invalid', message: 'expired' } }));

    await expect(request('/me')).rejects.toMatchObject({ code: 'portal_auth_invalid' });
    expect(ended).toHaveBeenCalledTimes(1);
    expect(__test.accessToken).toBeNull();
    expect(window.sessionStorage.getItem('mm_portal_refresh')).toBeNull();
  });

  it('keeps the session when the refresh fails for a temporary reason', async () => {
    setSession(tokens(1));
    const ended = vi.fn();
    onSessionEnd(ended);
    fetchMock
      .mockResolvedValueOnce(json(401, { error: { code: 'portal_auth_invalid', message: 'x' } }))
      .mockResolvedValueOnce(new Response('<html>502</html>', { status: 502 }));

    await expect(request('/me')).rejects.toMatchObject({ status: 502 });
    expect(ended).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem('mm_portal_refresh')).toBe('refresh-1');
  });

  it('keeps the stored session when a reload meets a rate-limited refresh', async () => {
    window.sessionStorage.setItem('mm_portal_refresh', 'refresh-9');
    fetchMock.mockResolvedValueOnce(json(429, { error: { code: 'rate_limited', message: 'slow', retry_after: 20 } }));

    await expect(request('/me')).rejects.toMatchObject({ status: 429, retryAfter: 20 });
    expect(window.sessionStorage.getItem('mm_portal_refresh')).toBe('refresh-9');
  });

  it('restores the access token from the stored refresh token after a reload', async () => {
    window.sessionStorage.setItem('mm_portal_refresh', 'refresh-9');
    fetchMock.mockResolvedValueOnce(json(200, tokens(10))).mockResolvedValueOnce(json(200, { me: true }));

    await expect(request('/me')).resolves.toEqual({ me: true });
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/auth\/refresh$/);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer access-10');
  });

  it('never sends a token on sign-in routes', async () => {
    setSession(tokens(1));
    fetchMock.mockResolvedValueOnce(json(200, tokens(2)));
    await api.login('a@b.example', 'x');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });
});

describe('errors', () => {
  it('reads the API error envelope', async () => {
    setSession(tokens(1));
    fetchMock.mockResolvedValueOnce(
      json(429, { error: { code: 'rate_limited', message: 'Too many', retry_after: 42 } }),
    );
    const err = await request('/me').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 429, code: 'rate_limited', retryAfter: 42 });
  });

  it('turns a non-JSON nginx error into a readable error', async () => {
    setSession(tokens(1));
    fetchMock.mockResolvedValueOnce(new Response('<html>413</html>', { status: 413 }));
    const err = await request('/catalog/import', { method: 'POST' }).catch((e) => e);
    expect(err).toMatchObject({ status: 413, code: 'http_413', message: 'That file is too large.' });
  });

  it('turns a network failure (or CORS block) into an error, not a crash', async () => {
    setSession(tokens(1));
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(request('/me')).rejects.toMatchObject({ status: 0, code: 'network' });
  });
});

describe('requests', () => {
  it('uploads the catalog as multipart without setting Content-Type', async () => {
    setSession(tokens(1));
    fetchMock.mockResolvedValueOnce(json(200, { status: 'succeeded' }));
    const file = new File(['sku,name\n'], 'p.csv', { type: 'text/csv' });

    await api.importCatalog(file, true);

    const init = fetchMock.mock.calls[0][1];
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.body.get('with_tags')).toBe('true');
    expect(init.headers['Content-Type']).toBeUndefined();
  });

  it('returns null for 204 and encodes path segments', async () => {
    setSession(tokens(1));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(api.revokeKey('ab/c')).resolves.toBeNull();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/b2b/portal/keys/ab%2Fc');
  });

  it('returns the body of a 202 (catalog sync) and null for an empty 202', async () => {
    setSession(tokens(1));
    fetchMock.mockResolvedValueOnce(json(202, { sync_id: 7 }));
    await expect(api.startSync()).resolves.toEqual({ sync_id: 7 });
    const init = fetchMock.mock.calls[0][1];
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/b2b/portal/catalog/sync');
    expect(init.method).toBe('POST');

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 202 }));
    await expect(request('/auth/forgot-password', { method: 'POST', body: {}, auth: false })).resolves.toBeNull();
  });
});
