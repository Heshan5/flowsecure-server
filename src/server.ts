import { createServer } from 'http';
import { Server } from 'socket.io';
import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { verifyAccessToken } from './lib/jwt';

async function main() {
  await prisma.$connect();
  const app = createApp();
  
  // Create HTTP server and attach Socket.io
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: env.clientOrigin,
      credentials: true,
    },
  });

  // Make io accessible in our Express routes
  app.set('io', io);

  // Security: Authenticate Socket connections
  io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    if (!token) return next(new Error('Authentication error'));
    try {
      socket.data.user = verifyAccessToken(token);
      next();
    } catch (err) {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    // When the frontend opens a board, it asks to join that board's "room"
    socket.on('joinBoard', (boardId) => {
      socket.join(boardId);
    });
  });

  httpServer.listen(env.port, () => {
    console.log(`🚀 FlowSecure API running on http://localhost:${env.port}`);
  });
}

main().catch((e) => {
  console.error('Failed to start server:', e);
  process.exit(1);
});