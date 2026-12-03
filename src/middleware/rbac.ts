import { NextFunction, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { ApiError } from './errorHandler';
import { Role } from '@prisma/client';

export function requireBoardRole(allowedRoles: Role[]) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    // Cast as string to fix the TypeScript error
    const boardId = (req.params.boardId || req.body.boardId) as string;
    const userId = req.user!.sub;

    if (!boardId) return next(new ApiError(400, 'Board ID is required'));

    const membership = await prisma.boardMember.findUnique({
      where: {
        boardId_userId: { boardId, userId },
      },
    });

    if (!membership) {
      return next(new ApiError(403, 'You do not have access to this board'));
    }

    if (!allowedRoles.includes(membership.role)) {
      return next(new ApiError(403, 'You do not have permission to perform this action'));
    }

    (req as any).boardRole = membership.role;
    next();
  };
}