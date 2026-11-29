import { describe, it, expect, afterAll } from "vitest";
import request from "supertest";
import { app } from "./app";
import { pool } from "./db";

afterAll(async () => {
  await pool.end();
});

describe("healthTest", () => {
  it("GET /health returns ok", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});

describe("create task", () => {
  it("POST /tasks creates a task and returns 201", async () => {
    const res = await request(app)
      .post("/tasks")
      .send({ title: "test task", description: "made by a test" });
    expect(res.status).toBe(201);
    expect(res.body.title).toBe("test task");
    expect(res.body.status).toBe("TODO");
    expect(typeof res.body.id).toBe("number");
    await request(app).delete(`/tasks/${res.body.id}`);
  });
});

describe("get one task", () => {
  it("GET /tasks/:id returns the task", async () => {
    const created = await request(app)
      .post("/tasks")
      .send({ title: "find me" });

    const res = await request(app).get(`/tasks/${created.body.id}`);

    expect(res.status).toBe(200);
    expect(res.body.title).toBe("find me");

    await request(app).delete(`/tasks/${created.body.id}`);
  });

  it("GET /tasks/:id returns 404 when the task does not exist", async () => {
    const res = await request(app).get("/tasks/2147483647");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Task not found" });
  });

  it("GET /tasks/abc returns 400 for an invalid id", async () => {
    const res = await request(app).get("/tasks/abc");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid id" });
  });
});

describe("validation", () => {
  it("POST /tasks without a title returns 400", async () => {
    const res = await request(app)
      .post("/tasks")
      .send({ description: "no title here" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid input");
  });
});
