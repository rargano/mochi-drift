import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { Router, type Request, type Response } from 'express';

const COOKIE_NAME = 'mochi_admin_session';
const SESSION_MS = 2 * 60 * 60 * 1000;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const PRIVATE_DEV_ORIGIN = /^http:\/\/(?:localhost|127\.0\.0\.1|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}):5173$/;
// Hash of the local development password. Production requires ADMIN_PASSWORD.
const DEV_PASSWORD_SALT = 'f8bdf4aefeecf43c5f8d3c067d26d95c';
const DEV_PASSWORD_HASH = 'ba2f6f356a0a129897a5b02026b9753bc1202c6295d6a03eccee74e42074c6565c85cbc600f2313fc5f6c0bc32117393b78629da55f9935b9711b886ef0df340';

interface Session { username: string; expiresAt: number }
interface Attempts { count: number; resetAt: number }
interface AdminOptions {
  username?: string;
  password?: string;
  production?: boolean;
  allowedOrigins?: ReadonlySet<string>;
}

export function createAdminRouter(options: AdminOptions = {}) {
  const production = options.production ?? process.env.NODE_ENV === 'production';
  const username = options.username ?? process.env.ADMIN_USER ?? 'adminx';
  const configuredPassword = options.password ?? process.env.ADMIN_PASSWORD;
  const enabled = !production || Boolean(configuredPassword);
  const salt = configuredPassword ? randomBytes(16) : Buffer.from(DEV_PASSWORD_SALT, 'hex');
  const expected = configuredPassword
    ? scryptSync(configuredPassword, salt, 64)
    : Buffer.from(DEV_PASSWORD_HASH, 'hex');
  const sessions = new Map<string, Session>();
  const attempts = new Map<string, Attempts>();
  const router = Router();

  function cookieOptions() {
    return { httpOnly: true, sameSite: 'strict' as const, secure: production, path: '/api/admin', maxAge: SESSION_MS };
  }

  function readToken(request: Request): string | undefined {
    const cookie = request.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${COOKIE_NAME}=`));
    const token = cookie?.slice(COOKIE_NAME.length + 1);
    return token && /^[a-f0-9]{64}$/.test(token) ? token : undefined;
  }

  function currentSession(request: Request): Session | undefined {
    const token = readToken(request);
    if (!token) return undefined;
    const session = sessions.get(token);
    if (session && session.expiresAt > Date.now()) return session;
    sessions.delete(token);
    return undefined;
  }

  function sameOrigin(request: Request): boolean {
    const origin = request.get('origin');
    if (!origin) return true;
    const host = request.get('x-forwarded-host') ?? request.get('host');
    const protocol = request.get('x-forwarded-proto') ?? request.protocol;
    return origin === `${protocol}://${host}` || Boolean(options.allowedOrigins?.has(origin)) ||
      (!production && PRIVATE_DEV_ORIGIN.test(origin));
  }

  function requireSameOrigin(request: Request, response: Response, next: () => void) {
    if (!sameOrigin(request)) return response.status(403).json({ error: 'Origin not allowed' });
    next();
  }

  router.post('/login', requireSameOrigin, (request, response) => {
    if (!enabled) return response.status(503).json({ authenticated: false, error: 'Admin login is not configured' });
    const ip = request.ip ?? 'unknown';
    const now = Date.now();
    for (const [token, session] of sessions) if (session.expiresAt <= now) sessions.delete(token);
    for (const [address, entry] of attempts) if (entry.resetAt <= now) attempts.delete(address);
    const prior = attempts.get(ip);
    const attempt = prior && prior.resetAt > now ? prior : { count: 0, resetAt: now + ATTEMPT_WINDOW_MS };
    if (attempt.count >= MAX_ATTEMPTS) {
      response.set('Retry-After', String(Math.ceil((attempt.resetAt - now) / 1000)));
      return response.status(429).json({ authenticated: false, error: 'Too many attempts' });
    }
    const suppliedUser = typeof request.body?.username === 'string' ? request.body.username : '';
    const suppliedPassword = typeof request.body?.password === 'string' ? request.body.password : '';
    const suppliedHash = scryptSync(suppliedPassword, salt, 64);
    const valid = suppliedUser === username && timingSafeEqual(suppliedHash, expected);
    if (!valid) {
      attempt.count++;
      attempts.set(ip, attempt);
      return response.status(401).json({ authenticated: false, error: 'Invalid credentials' });
    }
    attempts.delete(ip);
    const previous = readToken(request);
    if (previous) sessions.delete(previous);
    const token = randomBytes(32).toString('hex');
    sessions.set(token, { username, expiresAt: now + SESSION_MS });
    response.cookie(COOKIE_NAME, token, cookieOptions());
    return response.json({ authenticated: true, username });
  });

  router.get('/session', (request, response) => {
    const session = currentSession(request);
    return response.json(session
      ? { authenticated: true, username: session.username }
      : { authenticated: false });
  });

  router.post('/logout', requireSameOrigin, (request, response) => {
    const token = readToken(request);
    if (token) sessions.delete(token);
    response.clearCookie(COOKIE_NAME, { ...cookieOptions(), maxAge: undefined });
    return response.json({ authenticated: false });
  });

  return router;
}
