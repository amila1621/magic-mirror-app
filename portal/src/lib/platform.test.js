import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { __test, setSession } from './api.js';
import { __platformTest, platformApi, setPlatformSession } from './platform.js';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let fetchMock;

beforeEach(() => {
  __test.reset();
  __platformTest.reset();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

it('keeps admin and brand sessions apart', async () => {
  setSession({ access_token: 'brand-access', refresh_token: 'brand-refresh' });
  setPlatformSession({ access_token: 'admin-access', refresh_token: 'admin-refresh' });
  fetchMock.mockResolvedValue(json(200, {}));

  await platformApi.me();

  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe('/api/v1/b2b/platform/me');
  expect(init.headers.Authorization).toBe('Bearer admin-access');
  expect(sessionStorage.getItem('mm_portal_refresh')).toBe('brand-refresh');
  expect(sessionStorage.getItem('mm_platform_refresh')).toBe('admin-refresh');
});

it('sends the fresh authenticator code in a header, never in the URL', async () => {
  setPlatformSession({ access_token: 'admin-access', refresh_token: 'r' });
  fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

  await platformApi.deleteBrand('acme', '123456');

  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe('/api/v1/b2b/platform/brands/acme?confirm=acme');
  expect(url).not.toContain('123456');
  expect(init.method).toBe('DELETE');
  expect(init.headers['X-Platform-Code']).toBe('123456');
});

it('sends a fresh code when adding an admin or changing their status', async () => {
  setPlatformSession({ access_token: 'admin-access', refresh_token: 'r' });
  fetchMock.mockImplementation(async () => json(200, {}));

  await platformApi.inviteAdmin('new@magicmirror.example', undefined, '111111');
  await platformApi.updateAdmin(7, 'disabled', '222222');

  const [inviteUrl, invite] = fetchMock.mock.calls[0];
  expect(inviteUrl).toBe('/api/v1/b2b/platform/admins');
  expect(invite.headers['X-Platform-Code']).toBe('111111');
  const [updateUrl, update] = fetchMock.mock.calls[1];
  expect(updateUrl).toBe('/api/v1/b2b/platform/admins/7');
  expect(update.method).toBe('PATCH');
  expect(update.headers['X-Platform-Code']).toBe('222222');
});
