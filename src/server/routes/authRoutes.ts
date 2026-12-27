import { Router } from 'express';
import {
  addUserAddress,
  createEvalToken,
  getUserProfile,
  loginUser,
  signupUser,
  updateUserProfile,
} from '../services/authService.js';
import { getUserPreferenceMemory } from '../services/preferenceMemory.js';
import { requireAuth } from '../middleware/auth.js';
import {
  addressSchema,
  evalTokenSchema,
  loginSchema,
  signupSchema,
  updateProfileSchema,
} from '../utils/schemas.js';

export const authRouter = Router();

authRouter.post('/auth/signup', async (req, res, next) => {
  try {
    const input = signupSchema.parse(req.body);
    const result = await signupUser(input);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/auth/login', async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const result = await loginUser(input.email, input.password);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * Exact evaluation contract endpoint: POST /api/eval/token
 * Request: { diet: "veg" | "jain" | "eggetarian" | "nonveg", allergens: string[], city: string, budget: number }
 * Response: { token: "..." }
 */
authRouter.post('/eval/token', async (req, res, next) => {
  try {
    const input = evalTokenSchema.parse(req.body);
    const result = await createEvalToken(input);
    res.status(201).json({
      token: result.token,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/profile', requireAuth, async (req, res, next) => {
  try {
    const profile = await getUserProfile(req.user!.id);
    const memory = await getUserPreferenceMemory(req.user!.id);
    res.json({ profile, memory });
  } catch (err) {
    next(err);
  }
});

authRouter.patch('/profile', requireAuth, async (req, res, next) => {
  try {
    const input = updateProfileSchema.parse(req.body);
    const profile = await updateUserProfile(req.user!.id, input);
    res.json({ profile });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/profile/addresses', requireAuth, async (req, res, next) => {
  try {
    const input = addressSchema.parse(req.body);
    const address = await addUserAddress(req.user!.id, input);
    res.status(201).json({ address });
  } catch (err) {
    next(err);
  }
});

