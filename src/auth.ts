import { Router } from "express";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import argon2 from "argon2";
import { hex, z } from "zod";
import { pool } from "./db";

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

authRouter.post("/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: "Invalid input", details: parsed.error.issues });
  }

  const { email, password } = parsed.data;
  const passwordHash = await argon2.hash(password);

  try {
    const result = await pool.query(
      "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at",
      [email.toLowerCase(), passwordHash],
    );
    res.status(201).json(result.rows[0]);
  } catch (err: any) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "Email already registered" });
    }
    throw err;
  }
});
const JWT_SECRET = process.env.JWT_SECRET ?? "dev-only-secret";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function sha256(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

async function issueTokens(userId: number) {
  const accessToken = jwt.sign({ userId }, JWT_SECRET, { expiresIn: "15m" });

  const refreshToken = crypto.randomBytes(32).toString("hex");
  await pool.query(
    "INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '7 days')",
    [userId, sha256(refreshToken)],
  );

  return { accessToken, refreshToken };
}

authRouter.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input" });
  }

  const { email, password } = parsed.data;
  const result = await pool.query(
    "SELECT id, password_hash FROM users WHERE email = $1",
    [email.toLowerCase()],
  );
  const user = result.rows[0];

  if (!user || !(await argon2.verify(user.password_hash, password))) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  res.json(await issueTokens(user.id));
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

authRouter.post("/refresh", async (req, res) => {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input" });
  }

  const result = await pool.query(
    `UPDATE refresh_tokens
     SET revoked_at = now()
     WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()
     RETURNING user_id`,
    [sha256(parsed.data.refreshToken)],
  );

  if (result.rows.length === 0) {
    return res.status(401).json({ error: "Invalid refresh token" });
  }

  res.json(await issueTokens(result.rows[0].user_id));
});

authRouter.post("/logout", async (req, res) => {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input" });
  }

  await pool.query(
    "UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL",
    [sha256(parsed.data.refreshToken)],
  );

  res.status(204).send();
});
