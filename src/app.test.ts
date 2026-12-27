import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { app } from "./app";
import { pool } from "./db";

const email = `test-${Date.now()}@test.com`;
const password = "password123";
let accessToken = "";
let refreshToken = "";

const authHeader = () => ({ Authorization: `Bearer ${accessToken}` });

beforeAll(async () => {
  await request(app).post("/auth/register").send({ email, password });
  const res = await request(app).post("/auth/login").send({ email, password });
  accessToken = res.body.accessToken;
  refreshToken = res.body.refreshToken;
});

afterAll(async () => {
  // deleting the user also deletes their refresh tokens (ON DELETE CASCADE)
  await pool.query("DELETE FROM users WHERE email = $1", [email]);
  await pool.end();
});

describe("auth", () => {
  it("register rejects a duplicate email with 409", async () => {
    const res = await request(app)
      .post("/auth/register")
      .send({ email, password });
    expect(res.status).toBe(409);
  });

  it("login with a wrong password returns 401", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ email, password: "wrongpassword" });
    expect(res.status).toBe(401);
  });

  it("refresh rotates the token and rejects the old one", async () => {
    const first = await request(app)
      .post("/auth/refresh")
      .send({ refreshToken });
    expect(first.status).toBe(200);
    expect(first.body.refreshToken).not.toBe(refreshToken);

    const reuse = await request(app)
      .post("/auth/refresh")
      .send({ refreshToken });
    expect(reuse.status).toBe(401);

    refreshToken = first.body.refreshToken;
  });

  it("logout revokes the refresh token", async () => {
    const out = await request(app).post("/auth/logout").send({ refreshToken });
    expect(out.status).toBe(204);

    const after = await request(app)
      .post("/auth/refresh")
      .send({ refreshToken });
    expect(after.status).toBe(401);
  });

  it("rejects an expired access token with 401", async () => {
    const expired = jwt.sign(
      { userId: 1 },
      process.env.JWT_SECRET ?? "dev-only-secret",
      { expiresIn: "-10s" },
    );
    const res = await request(app)
      .get("/tasks")
      .set("Authorization", `Bearer ${expired}`);
    expect(res.status).toBe(401);
  });

  it("GET /tasks without a token returns 401", async () => {
    const res = await request(app).get("/tasks");
    expect(res.status).toBe(401);
  });
});

describe("health", () => {
  it("GET /health is open and returns ok", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});

describe("tasks (with auth)", () => {
  it("POST /tasks creates a task and returns 201", async () => {
    const res = await request(app)
      .post("/tasks")
      .set(authHeader())
      .send({ title: "test task", description: "made by a test" });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe("test task");
    expect(res.body.status).toBe("TODO");

    await request(app).delete(`/tasks/${res.body.id}`).set(authHeader());
  });

  it("GET /tasks/:id returns the task", async () => {
    const created = await request(app)
      .post("/tasks")
      .set(authHeader())
      .send({ title: "find me" });

    const res = await request(app)
      .get(`/tasks/${created.body.id}`)
      .set(authHeader());
    expect(res.status).toBe(200);
    expect(res.body.title).toBe("find me");

    await request(app).delete(`/tasks/${created.body.id}`).set(authHeader());
  });

  it("GET /tasks/:id returns 404 for a missing task", async () => {
    const res = await request(app).get("/tasks/2147483647").set(authHeader());
    expect(res.status).toBe(404);
  });

  it("GET /tasks/abc returns 400", async () => {
    const res = await request(app).get("/tasks/abc").set(authHeader());
    expect(res.status).toBe(400);
  });

  it("POST /tasks without a title returns 400", async () => {
    const res = await request(app)
      .post("/tasks")
      .set(authHeader())
      .send({ description: "no title" });
    expect(res.status).toBe(400);
  });
});
