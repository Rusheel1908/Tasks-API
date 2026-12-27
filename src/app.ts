import express from "express";
import { z } from "zod";
import { pool } from "./db";
import { authRouter } from "./auth";
import { requireAuth } from "./middleware";

export const app = express();
app.use(express.json());
app.use("/auth", authRouter);

const STATUSES = ["TODO", "IN_PROGRESS", "DONE"] as const;

const createTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
});

const updateTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  status: z.enum(STATUSES),
});

const listQuerySchema = z.object({
  status: z.enum(STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

const idSchema = z.coerce.number().int().positive().max(2147483647);

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});
app.use("/tasks", requireAuth);

app.get("/tasks", async (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input" });
  }

  const { status, page, limit } = parsed.data;
  const offset = (page - 1) * limit;

  const result = await pool.query(
    "SELECT * FROM tasks WHERE ($1::text IS NULL OR status = $1) ORDER BY id LIMIT $2 OFFSET $3",
    [status ?? null, limit, offset],
  );
  const count = await pool.query(
    "SELECT COUNT(*) FROM tasks WHERE ($1::text IS NULL OR status = $1)",
    [status ?? null],
  );

  res.json({
    data: result.rows,
    page,
    limit,
    total: Number(count.rows[0].count),
  });
});

app.get("/tasks/:id", async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  if (!id.success) {
    return res.status(400).json({ error: "Invalid id" });
  }
  const result = await pool.query("SELECT * FROM tasks WHERE id = $1", [
    req.params.id,
  ]);

  if (result.rows.length === 0) {
    return res.status(404).json({ error: "Task not found" });
  }

  res.json(result.rows[0]);
});

app.post("/tasks", async (req, res) => {
  const parsed = createTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: "Invalid input", details: parsed.error.issues });
  }

  const { title, description } = parsed.data;
  const result = await pool.query(
    "INSERT INTO tasks (title, description) VALUES ($1, $2) RETURNING *",
    [title, description],
  );
  res.status(201).json(result.rows[0]);
});

app.put("/tasks/:id", async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  if (!id.success) {
    return res.status(400).json({ error: "Invalid id" });
  }
  const parsed = updateTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input" });
  }

  const { title, description, status } = parsed.data;
  const result = await pool.query(
    "UPDATE tasks SET title = $1, description = $2, status = $3 WHERE id = $4 RETURNING *",
    [title, description, status, req.params.id],
  );

  if (result.rows.length === 0) {
    return res.status(404).json({ error: "Task not found" });
  }

  res.json(result.rows[0]);
});

app.delete("/tasks/:id", async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  if (!id.success) {
    return res.status(400).json({ error: "Invalid id" });
  }
  const result = await pool.query(
    "DELETE FROM tasks WHERE id = $1 RETURNING *",
    [req.params.id],
  );

  if (result.rows.length === 0) {
    return res.status(404).json({ error: "Task not found" });
  }

  res.status(204).send();
});

app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  },
);

