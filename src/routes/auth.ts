import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { prisma } from '../lib/prisma';
import { hashPassword, verifyPassword } from '../lib/password';
import { signAccessToken, signRefreshToken, verifyRefreshToken, hashToken } from '../lib/jwt';
import { registerSchema, loginSchema } from '../validation/auth';
import { ApiError } from '../middleware/errorHandler';
import { requireAuth } from '../middleware/auth';
import { env } from '../config/env';

export const authRouter = Router();
const REFRESH_COOKIE = 'refresh_token';

const cookieOpts = {
  httpOnly: true,
  secure: env.isProd,
  sameSite: 'lax' as const,
  path: '/',
  maxAge: env.refreshTokenDays * 24 * 60 * 60 * 1000,
};

async function issueTokens(user: { id: string; email: string }) {
  const accessToken = signAccessToken({ sub: user.id, email: user.email });
  const refreshToken = signRefreshToken({ sub: user.id, jti: crypto.randomUUID() });

  const expiresAt = new Date(Date.now() + env.refreshTokenDays * 24 * 60 * 60 * 1000);

  await prisma.refreshToken.create({
    data: { tokenHash: hashToken(refreshToken), userId: user.id, expiresAt },
  });

  return { accessToken, refreshToken };
}

authRouter.post('/register', async (req: Request, res: Response) => {
  const body = registerSchema.parse(req.body);
  const existing = await prisma.user.findUnique({ where: { email: body.email } });
  if (existing) throw new ApiError(409, 'Email already in use');

  const user = await prisma.user.create({
    data: { email: body.email, name: body.name, passwordHash: await hashPassword(body.password) },
  });

  const { accessToken, refreshToken } = await issueTokens(user);
  res.cookie(REFRESH_COOKIE, refreshToken, cookieOpts);
  res.status(201).json({ accessToken, user: { id: user.id, email: user.email, name: user.name } });
});

authRouter.post('/login', async (req: Request, res: Response) => {
  const body = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user) throw new ApiError(401, 'Invalid credentials');

  const ok = await verifyPassword(body.password, user.passwordHash);
  if (!ok) throw new ApiError(401, 'Invalid credentials');

  const { accessToken, refreshToken } = await issueTokens(user);
  res.cookie(REFRESH_COOKIE, refreshToken, cookieOpts);
  res.json({ accessToken, user: { id: user.id, email: user.email, name: user.name } });
});

authRouter.post('/refresh', async (req: Request, res: Response) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) throw new ApiError(401, 'No refresh token');

  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    throw new ApiError(401, 'Invalid refresh token');
  }

  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!stored || stored.expiresAt < new Date()) throw new ApiError(401, 'Refresh token expired');

  await prisma.refreshToken.delete({ where: { id: stored.id } });
  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) throw new ApiError(401, 'User not found');

  const { accessToken, refreshToken } = await issueTokens(user);
  res.cookie(REFRESH_COOKIE, refreshToken, cookieOpts);
  res.json({ accessToken });
});

authRouter.post('/logout', async (req: Request, res: Response) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (token) {
    await prisma.refreshToken.delete({ where: { tokenHash: hashToken(token) } }).catch(() => void 0);
  }
  res.clearCookie(REFRESH_COOKIE, { ...cookieOpts, maxAge: undefined });
  res.status(204).end();
});

authRouter.get('/me', requireAuth, async (req: Request, res: Response) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.sub },
    select: { id: true, email: true, name: true, createdAt: true },
  });
  if (!user) throw new ApiError(404, 'User not found');
  res.json({ user });
});