import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { requireBoardRole } from '../middleware/rbac';
import { ApiError } from '../middleware/errorHandler';
import { Role } from '@prisma/client';

export const columnRouter = Router();

columnRouter.use(requireAuth);

// Create a new column (Only ADMIN or MEMBER)
columnRouter.post(
  '/:boardId/columns',
  requireBoardRole([Role.ADMIN, Role.MEMBER]),
  async (req: Request, res: Response) => {
    const { title } = req.body;
    const boardId = req.params.boardId as string;

    if (!title) throw new ApiError(400, 'Column title is required');

    const lastColumn = await prisma.column.findFirst({
      where: { boardId },
      orderBy: { order: 'desc' },
    });

    const order = lastColumn ? lastColumn.order + 1 : 0;

    const column = await prisma.column.create({
      data: { title, boardId, order },
    });

    const io = req.app.get('io');
    if (io) io.to(boardId).emit('columnCreated', column);

    res.status(201).json({ column });
  }
);

// Delete a column (Only ADMIN or MEMBER)
columnRouter.delete(
  '/:boardId/columns/:columnId',
  requireBoardRole([Role.ADMIN, Role.MEMBER]),
  async (req: Request, res: Response) => {
    // FIXED: Explicitly cast to string so Prisma stops complaining
    const boardId = req.params.boardId as string;
    const columnId = req.params.columnId as string;

    await prisma.column.delete({ where: { id: columnId } });

    const io = req.app.get('io');
    if (io) io.to(boardId).emit('columnDeleted', columnId);

    res.status(204).end();
  }
);

// Create a new card in a column (Only ADMIN or MEMBER)
columnRouter.post(
  '/columns/:columnId/cards',
  async (req: Request, res: Response) => {
    const { title, description } = req.body;
    const columnId = req.params.columnId as string;

    if (!title) throw new ApiError(400, 'Card title is required');

    const column = await prisma.column.findUnique({ where: { id: columnId } });
    if (!column) throw new ApiError(404, 'Column not found');

    const membership = await prisma.boardMember.findUnique({
      where: { boardId_userId: { boardId: column.boardId, userId: req.user!.sub } },
    });

    if (!membership || membership.role === Role.VIEWER) {
      throw new ApiError(403, 'You do not have permission to add cards');
    }

    const lastCard = await prisma.card.findFirst({
      where: { columnId },
      orderBy: { order: 'desc' },
    });

    const order = lastCard ? lastCard.order + 1 : 0;

    const card = await prisma.card.create({
      data: { title, description, columnId, order },
    });

    const io = req.app.get('io');
    if (io) io.to(column.boardId).emit('cardCreated', { columnId, card });

    res.status(201).json({ card });
  }
);

// Delete a card (Only ADMIN or MEMBER)
columnRouter.delete(
  '/columns/:columnId/cards/:cardId',
  async (req: Request, res: Response) => {
    // FIXED: Explicitly cast to string
    const columnId = req.params.columnId as string;
    const cardId = req.params.cardId as string;

    const column = await prisma.column.findUnique({ where: { id: columnId } });
    if (!column) throw new ApiError(404, 'Column not found');

    const membership = await prisma.boardMember.findUnique({
      where: { boardId_userId: { boardId: column.boardId, userId: req.user!.sub } },
    });

    if (!membership || membership.role === Role.VIEWER) {
      throw new ApiError(403, 'You do not have permission to delete cards');
    }

    await prisma.card.delete({ where: { id: cardId } });

    const io = req.app.get('io');
    if (io) io.to(column.boardId).emit('cardDeleted', { columnId, cardId });

    res.status(204).end();
  }
);