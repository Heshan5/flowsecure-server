import { z } from 'zod';

export const registerSchema = z.object({
  email: z.email().toLowerCase(),
  name: z.string().min(2).max(50),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
});

export const loginSchema = z.object({
  email: z.email().toLowerCase(),
  password: z.string().min(1),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;