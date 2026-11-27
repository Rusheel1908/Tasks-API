"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const zod_1 = require("zod");
const db_1 = require("./db");
const app = (0, express_1.default)();
app.use(express_1.default.json());
const STATUSES = ["TODO", "IN_PROGRESS", "DONE"];
const createTaskSchema = zod_1.z.object({
    title: zod_1.z.string().min(1),
    description: zod_1.z.string().optional(),
});
const updateTaskSchema = zod_1.z.object({
    title: zod_1.z.string().min(1),
    description: zod_1.z.string().optional(),
    status: zod_1.z.enum(STATUSES),
});
const listQuerySchema = zod_1.z.object({
    status: zod_1.z.enum(STATUSES).optional(),
    page: zod_1.z.coerce.number().int().min(1).default(1),
    limit: zod_1.z.coerce.number().int().min(1).max(100).default(10),
});
const idSchema = zod_1.z.coerce.number().int().positive().max(2147483647);
app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
});
app.get("/tasks", async (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) {
        return res.status(400).json({ error: "Invalid id" });
    }
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) {
        return res.status(400).json({ error: "Invalid input" });
    }
    const { status, page, limit } = parsed.data;
    const offset = (page - 1) * limit;
    const result = await db_1.pool.query("SELECT * FROM tasks WHERE ($1::text IS NULL OR status = $1) ORDER BY id LIMIT $2 OFFSET $3", [status ?? null, limit, offset]);
    const count = await db_1.pool.query("SELECT COUNT(*) FROM tasks WHERE ($1::text IS NULL OR status = $1)", [status ?? null]);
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
    const result = await db_1.pool.query("SELECT * FROM tasks WHERE id = $1", [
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
    const result = await db_1.pool.query("INSERT INTO tasks (title, description) VALUES ($1, $2) RETURNING *", [title, description]);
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
    const result = await db_1.pool.query("UPDATE tasks SET title = $1, description = $2, status = $3 WHERE id = $4 RETURNING *", [title, description, status, req.params.id]);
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
    const result = await db_1.pool.query("DELETE FROM tasks WHERE id = $1 RETURNING *", [req.params.id]);
    if (result.rows.length === 0) {
        return res.status(404).json({ error: "Task not found" });
    }
    res.status(204).send();
});
app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
});
app.listen(3000, () => {
    console.log("Server on http://localhost:3000");
});
