/**
 * Passwords and tokens must never reach logs (error logger, Logger.error).
 * A failed login used to print {"email":..., "password":...} in full.
 */
import { redactSensitive, REDACTED } from '../redact';
import errorLogger from '../errorLogger';
import Logger from '../logger';

const SECRET = 'Sup3r$ecret!';

describe('redactSensitive', () => {
  test('redacts a login body kept by axios as a JSON string', () => {
    const body = JSON.stringify({ email: 'a@b.c', password: SECRET });
    const out = redactSensitive(body);
    expect(out).not.toContain(SECRET);
    expect(JSON.parse(out)).toEqual({ email: 'a@b.c', password: REDACTED });
  });

  test('redacts nested password and token fields in objects and arrays', () => {
    const out = redactSensitive({
      user: { email: 'a@b.c', current_password: SECRET, newPassword: SECRET },
      tokens: [{ access_token: SECRET }],
      refreshToken: SECRET,
      headers: { Authorization: `Bearer ${SECRET}` },
      api_key: SECRET,
      keep: 'visible',
    });
    expect(JSON.stringify(out)).not.toContain(SECRET);
    expect(out.user.email).toBe('a@b.c');
    expect(out.keep).toBe('visible');
  });

  test('redacts inline secrets in plain strings', () => {
    const out = redactSensitive(`Bearer ${SECRET}abc and password=${SECRET} token: ${SECRET}`);
    expect(out).not.toContain(SECRET);
  });

  test('does not change the input', () => {
    const input = { password: SECRET };
    redactSensitive(input);
    expect(input.password).toBe(SECRET);
  });

  test('leaves non-sensitive values and null alone', () => {
    expect(redactSensitive(null)).toBeNull();
    expect(redactSensitive(42)).toBe(42);
    expect(redactSensitive('not json { at all')).toBe('not json { at all');
    expect(redactSensitive({ email: 'a@b.c' })).toEqual({ email: 'a@b.c' });
  });
});

describe('errorLogger', () => {
  test('a failed login is stored and printed without the password', () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const spyLog = jest.spyOn(console, 'log').mockImplementation(() => {});
    const body = JSON.stringify({ email: 'a@b.c', password: SECRET });

    errorLogger.logApiError(new Error('Invalid email or password'), '/auth/login', body, {
      detail: 'Invalid email or password',
    });

    const printed = JSON.stringify([...spy.mock.calls, ...spyLog.mock.calls]);
    expect(printed).not.toContain(SECRET);
    expect(JSON.stringify(errorLogger.errors)).not.toContain(SECRET);
    spy.mockRestore();
    spyLog.mockRestore();
  });
});

describe('Logger.error', () => {
  test('redacts objects and reduces errors to name and message', () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const err = Object.assign(new Error('Request failed'), {
      config: { data: JSON.stringify({ password: SECRET }) },
    });

    Logger.error('Login failed', { password: SECRET }, err);

    const printed = JSON.stringify(spy.mock.calls);
    expect(printed).not.toContain(SECRET);
    expect(printed).toContain('Request failed');
    spy.mockRestore();
  });
});
