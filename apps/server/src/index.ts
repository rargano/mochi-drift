import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import cors from 'cors';
import express, { type ErrorRequestHandler } from 'express';
import { Server } from 'socket.io';
import {
  GAME_VERSION,
  isValidCharacterId,
  isValidPlayerName,
  isValidRoomCode,
} from '@mochi-drift/shared';
import type { ClientToServerEvents, ServerToClientEvents } from '@mochi-drift/shared';
import { RoomManager } from './room-manager.js';
import { createAdminRouter } from './admin-auth.js';

const port = Number(process.env.PORT ?? 3001);
const renderOrigin = process.env.RENDER_EXTERNAL_URL ??
  (process.env.RENDER_EXTERNAL_HOSTNAME ? `https://${process.env.RENDER_EXTERNAL_HOSTNAME}` : undefined);
const clientOrigin = process.env.CLIENT_ORIGIN ?? renderOrigin ?? 'http://localhost:5173';
const configuredOrigins = new Set(clientOrigin.split(',').map(origin => origin.trim()).filter(Boolean));
const privateDevOrigin = /^http:\/\/(?:localhost|127\.0\.0\.1|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}):5173$/;
function allowOrigin(origin: string | undefined, callback: (error: Error | null, allow?: boolean) => void) {
  const allowed = !origin || configuredOrigins.has(origin) || (process.env.NODE_ENV !== 'production' && privateDevOrigin.test(origin));
  callback(allowed ? null : new Error('Origin not allowed'), allowed);
}
const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: allowOrigin, credentials: true }));
app.use('/api/admin', express.json({ limit: '2kb' }), createAdminRouter({ allowedOrigins: configuredOrigins }));

app.get('/health', (_request, response) => {
  response.json({ ok: true, game: 'mochi-drift', version: GAME_VERSION });
});

if (process.env.NODE_ENV === 'production') {
  const serverDirectory = path.dirname(fileURLToPath(import.meta.url));
  const clientDirectory = path.resolve(serverDirectory, '../../client/dist');
  app.use(express.static(clientDirectory, { index: false, maxAge: '1h' }));
  app.get('/', (_request, response) => response.sendFile(path.join(clientDirectory, 'index.html')));
}

const corsErrorHandler: ErrorRequestHandler = (error, _request, response, next) => {
  if (error instanceof Error && error.message === 'Origin not allowed') {
    response.status(403).json({ ok: false, error: 'Origin not allowed' });
    return;
  }
  next(error);
};
app.use(corsErrorHandler);

const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: { origin: allowOrigin },
});

const rooms = new RoomManager(io);

io.on('connection', (socket) => {
  socket.emit('server:hello', { version: GAME_VERSION });

  // ── Room: Create ──────────────────────────────────────────────
  socket.on('room:create', (data, ack) => {
    if (typeof ack !== 'function') return;
    if (!data || typeof data !== 'object') return ack({ ok: false, error: 'ข้อมูลไม่ถูกต้อง' });
    const { playerName, character } = data;
    if (!isValidPlayerName(playerName)) return ack({ ok: false, error: 'ชื่อต้องยาว 1–20 ตัวอักษร' });
    if (!isValidCharacterId(character)) return ack({ ok: false, error: 'ตัวละครไม่ถูกต้อง' });
    const result = rooms.createRoom(socket, playerName, character);
    ack(result);
  });

  // ── Room: Join ────────────────────────────────────────────────
  socket.on('room:join', (data, ack) => {
    if (typeof ack !== 'function') return;
    if (!data || typeof data !== 'object') return ack({ ok: false, error: 'ข้อมูลไม่ถูกต้อง' });
    const { roomCode, playerName, character } = data;
    if (!isValidRoomCode(roomCode)) return ack({ ok: false, error: 'รหัสห้องไม่ถูกต้อง' });
    if (!isValidPlayerName(playerName)) return ack({ ok: false, error: 'ชื่อต้องยาว 1–20 ตัวอักษร' });
    if (!isValidCharacterId(character)) return ack({ ok: false, error: 'ตัวละครไม่ถูกต้อง' });
    const result = rooms.joinRoom(socket, roomCode, playerName, character);
    ack(result);
  });

  socket.on('room:recover', (data, ack) => {
    if (typeof ack !== 'function') return;
    if (!data || typeof data !== 'object') return ack({ ok: false, error: 'ข้อมูลไม่ถูกต้อง' });
    const result = rooms.recoverRoom(socket, data.roomCode, data.token);
    ack(result);
    if (result.ok) rooms.resumeIfReady(socket);
  });

  // ── Room: Ready ───────────────────────────────────────────────
  socket.on('room:track', (data) => { rooms.setTrack(socket, data?.trackId); });

  socket.on('room:ready', (data) => {
    if (!data || typeof data !== 'object') return;
    rooms.setReady(socket, !!data.ready);
  });

  // ── Room: Loaded ──────────────────────────────────────────────
  socket.on('room:loaded', () => {
    rooms.confirmLoaded(socket);
  });

  socket.on('race:update', (data) => {
    if (!data || typeof data !== 'object') return;
    rooms.relayRaceState(socket, data);
  });

  socket.on('race:finish', (data) => {
    if (!data || typeof data !== 'object') return;
    rooms.finishRace(socket, data);
  });

  socket.on('race:rock', (data) => {
    if (!data || typeof data !== 'object') return;
    rooms.relayRock(socket, data);
  });

  socket.on('voice:signal', (data) => {
    rooms.relayVoice(socket, data);
  });

  socket.on('room:emote', (data) => {
    rooms.relayEmote(socket, data);
  });

  socket.on('voice:servers', (ack) => {
    if (typeof ack === 'function') ack(rooms.voiceServers(socket));
  });

  socket.on('room:rematch', () => {
    rooms.requestRematch(socket);
  });

  // ── Room: Leave ───────────────────────────────────────────────
  socket.on('room:leave', () => {
    rooms.leaveRoom(socket);
  });

  // ── Disconnect ────────────────────────────────────────────────
  socket.on('disconnect', () => {
    rooms.handleDisconnect(socket);
  });
});

httpServer.listen(port, () => {
  console.log(`Mochi Drift server ready at http://localhost:${port}`);
});

function shutdown(signal: string) {
  console.log(`Mochi Drift received ${signal}; closing connections`);
  io.close(() => httpServer.close(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
