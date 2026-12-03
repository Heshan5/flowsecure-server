import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { requireBoardRole } from '../middleware/rbac';
import { ApiError } from '../middleware/errorHandler';
import { Role } from '@prisma/client';

export const boardRouter = Router();

boardRouter.use(requireAuth);

// 1. Create a new board
boardRouter.post('/', async (req: Request, res: Response) => {
  const { name } = req.body;
  const userId = req.user!.sub;

  if (!name) throw new ApiError(400, 'Board name is required');

  const board = await prisma.board.create({
    data: {
      name,
      ownerId: userId,
      inviteCode: crypto.randomBytes(4).toString('hex'),
      members: {
        create: {
          userId,
          role: Role.ADMIN,
        },
      },
    },
  });

  res.status(201).json({ board });
});

// 2. Get all boards for the logged-in user
boardRouter.get('/', async (req: Request, res: Response) => {
  const userId = req.user!.sub;

  const boards = await prisma.board.findMany({
    where: {
      members: { some: { userId } },
    },
    include: {
      _count: { select: { members: true } },
    },
  });

  res.json({ boards });
});

// 3. Join a board using an invite code
boardRouter.post('/join', async (req: Request, res: Response) => {
  const { inviteCode } = req.body;
  const userId = req.user!.sub;

  const board = await prisma.board.findUnique({
    where: { inviteCode },
  });

  if (!board) throw new ApiError(404, 'Invalid invite code');

  const existing = await prisma.boardMember.findUnique({
    where: { boardId_userId: { boardId: board.id, userId } },
  });

  if (existing) throw new ApiError(400, 'You are already a member of this board');

  await prisma.boardMember.create({
    data: { boardId: board.id, userId, role: Role.MEMBER },
  });

  res.json({ message: 'Successfully joined board', boardId: board.id });
});

// 4. Get a specific board's details
boardRouter.get(
  '/:boardId',
  requireBoardRole([Role.ADMIN, Role.MEMBER, Role.VIEWER]),
  async (req: Request, res: Response) => {
    const boardId = req.params.boardId as string; // <-- FIXED HERE

    const board = await prisma.board.findUnique({
      where: { id: boardId }, // <-- FIXED HERE
      include: {
        columns: {
          orderBy: { order: 'asc' },
          include: { cards: { orderBy: { order: 'asc' } } },
        },
        members: {
          include: { user: { select: { id: true, name: true, email: true } } },
        },
      },
    });

    if (!board) throw new ApiError(404, 'Board not found');

    res.json({ board });
  }
);

// 5. Invite/Promote a user (ONLY ADMINS)
boardRouter.post(
  '/:boardId/invite',
  requireBoardRole([Role.ADMIN]),
  async (req: Request, res: Response) => {
    const { email, role } = req.body;
    const boardId = req.params.boardId as string; // <-- FIXED HERE

    if (!email || !Object.values(Role).includes(role)) {
      throw new ApiError(400, 'Valid email and role are required');
    }

    const userToInvite = await prisma.user.findUnique({ where: { email } });
    if (!userToInvite) throw new ApiError(404, 'User not found. They must register first.');

    const existing = await prisma.boardMember.findUnique({
      where: { boardId_userId: { boardId, userId: userToInvite.id } },
    });
    if (existing) throw new ApiError(400, 'User is already in this board');

    await prisma.boardMember.create({
      data: { boardId, userId: userToInvite.id, role },
    });

    res.json({ message: `${userToInvite.name} added as ${role}` });
  }
);