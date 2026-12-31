import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import express from 'express';
import { createAdminRouter } from '../dist/admin-auth.js';

test('admin login, session and logout use a server-side cookie', async () => {
  const app = express();
  app.use('/api/admin', express.json(), createAdminRouter({
    username: 'test-admin', password: 'test-password', production: false,
  }));
  const server = createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/admin`;
  const post = (path, body, cookie) => fetch(`${base}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
  try {
    assert.deepEqual(await (await fetch(`${base}/session`)).json(), { authenticated: false });
    const denied = await post('/login', { username: 'test-admin', password: 'wrong' });
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get('set-cookie'), null);
    const rejectedOrigin = await fetch(`${base}/login`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://unrelated.example' },
      body: JSON.stringify({ username: 'test-admin', password: 'test-password' }),
    });
    assert.equal(rejectedOrigin.status, 403);
    const devLanOrigin = await fetch(`${base}/login`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://192.168.1.15:5173' },
      body: JSON.stringify({ username: 'test-admin', password: 'test-password' }),
    });
    assert.equal(devLanOrigin.status, 200);
    const login = await post('/login', { username: 'test-admin', password: 'test-password' });
    assert.equal(login.status, 200);
    assert.deepEqual(await login.json(), { authenticated: true, username: 'test-admin' });
    const cookieHeader = login.headers.get('set-cookie');
    assert.match(cookieHeader, /HttpOnly/);
    assert.match(cookieHeader, /SameSite=Strict/);
    const cookie = cookieHeader.split(';')[0];
    assert.deepEqual(await (await fetch(`${base}/session`, { headers: { cookie } })).json(),
      { authenticated: true, username: 'test-admin' });
    const logout = await post('/logout', {}, cookie);
    assert.equal(logout.status, 200);
    assert.deepEqual(await (await fetch(`${base}/session`, { headers: { cookie } })).json(),
      { authenticated: false });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
