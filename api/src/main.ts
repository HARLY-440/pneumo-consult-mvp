import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import { env } from "./config/env";
import { prisma } from "./db/client";
import { signToken } from "./auth/jwt";
import { requireAuth, AuthedRequest } from "./auth/requireAuth";
import { requireRole } from "./auth/requireRole";

const app = express();

app.use(express.json());
app.use(cookieParser());

app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
  })
);

app.get("/", (_req, res) => {
  res.send("API Pneumo Consult MVP ✅ (try /health, /consultations)");
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, message: "API running" });
});

function asNonEmptyString(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s.length ? s : null;
}

function asIntInRange(v: unknown, min: number, max: number): number | null {
  const n = Number(v);
  if (!Number.isInteger(n)) return null;
  if (n < min || n > max) return null;
  return n;
}

/**
 * 1) SETUP (une seule fois)
 * Crée le 1er user en admin si aucun user n'existe.
 */
app.post("/auth/setup", async (req, res) => {
  try {
    const email = asNonEmptyString(req.body?.email);
    const password = asNonEmptyString(req.body?.password);

    if (!email) return res.status(400).json({ error: "email required" });
    if (!password || password.length < 6) return res.status(400).json({ error: "password min 6 chars" });

    const count = await prisma.user.count();
    if (count > 0) return res.status(403).json({ error: "Setup already done" });

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: { email: email.toLowerCase(), passwordHash, role: "admin" },
      select: { id: true, email: true, role: true },
    });

    return res.status(201).json({ user });
  } catch (err) {
    console.error("SETUP ERROR:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * 2) LOGIN
 */
app.post("/auth/login", async (req, res) => {
  try {
    const email = asNonEmptyString(req.body?.email);
    const password = asNonEmptyString(req.body?.password);

    if (!email) return res.status(400).json({ error: "email required" });
    if (!password) return res.status(400).json({ error: "password required" });

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      select: { id: true, email: true, role: true, passwordHash: true },
    });

    if (!user) return res.status(401).json({ error: "Invalid credentials" });

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: "Invalid credentials" });

    const token = signToken({ userId: user.id, role: user.role });

    return res.json({
      token,
      user: { id: user.id, email: user.email, role: user.role },
    });
  } catch (err) {
    console.error("LOGIN ERROR:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * 3) ME
 */
app.get("/auth/me", requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.userId;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true },
    });

    return res.json({ user });
  } catch (err) {
    console.error("ME ERROR:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * 4) REGISTER (admin only)
 */
app.post("/auth/register", requireAuth, requireRole("admin"), async (req: AuthedRequest, res) => {
  try {
    const email = asNonEmptyString(req.body?.email);
    const password = asNonEmptyString(req.body?.password);
    const role = asNonEmptyString(req.body?.role);

    if (!email) return res.status(400).json({ error: "email required" });
    if (!password || password.length < 6) return res.status(400).json({ error: "password min 6 chars" });

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        email: email.toLowerCase(),
        passwordHash,
        role: role === "admin" ? "admin" : "doctor",
      },
      select: { id: true, email: true, role: true },
    });

    return res.status(201).json({ user });
  } catch (err: any) {
    // unique email
    if (String(err?.message || "").toLowerCase().includes("unique")) {
      return res.status(409).json({ error: "Email already exists" });
    }
    console.error("REGISTER ERROR:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * 5) CONSULTATIONS (auth required)
 */
app.use("/consultations", requireAuth);

/**
 * CREATE consultation (owner = current user)
 */
app.post("/consultations", async (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.userId;

    const patientName = asNonEmptyString(req.body?.patientName);
    const patientAge = asIntInRange(req.body?.patientAge, 0, 130);
    const clinicalNotes = typeof req.body?.clinicalNotes === "string" ? req.body.clinicalNotes : "";
    const diagnosis = asNonEmptyString(req.body?.diagnosis);
    const prescription = typeof req.body?.prescription === "string" ? req.body.prescription : "";

    if (!patientName) return res.status(400).json({ error: "patientName is required" });
    if (patientAge === null) return res.status(400).json({ error: "patientAge must be a valid integer (0-130)" });
    if (!diagnosis) return res.status(400).json({ error: "diagnosis is required" });

    const created = await prisma.consultation.create({
      data: {
        patientName,
        patientAge,
        clinicalNotes,
        diagnosis,
        prescription,
        userId,
      },
      include: { user: { select: { email: true, role: true } } },
    });

    return res.status(201).json(created);
  } catch (err) {
    console.error("CREATE CONSULT ERROR:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * LIST consultations (tout le monde voit tout)
 */
app.get("/consultations", async (_req: AuthedRequest, res) => {
  try {
    const rows = await prisma.consultation.findMany({
      orderBy: { createdAt: "desc" },
      include: { user: { select: { email: true, role: true } } },
    });

    return res.json(rows);
  } catch (err) {
    console.error("LIST CONSULT ERROR:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * GET by id (tout le monde voit)
 */
app.get("/consultations/:id", async (req: AuthedRequest, res) => {
  try {
    const { id } = req.params;

    const row = await prisma.consultation.findUnique({
      where: { id },
      include: { user: { select: { email: true, role: true } } }, // ✅ role ajouté
    });

    if (!row) return res.status(404).json({ error: "Not found" });
    return res.json(row);
  } catch (err) {
    console.error("GET CONSULT ERROR:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * PATCH by id (owner ou admin)
 */
app.patch("/consultations/:id", async (req: AuthedRequest, res) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const role = req.user!.role;

    const row = await prisma.consultation.findUnique({ where: { id } });
    if (!row) return res.status(404).json({ error: "Not found" });

    const canEdit = role === "admin" || row.userId === userId;
    if (!canEdit) return res.status(403).json({ error: "Forbidden (not owner)" });

    const data: any = {};
    if (req.body?.patientName !== undefined) {
      const v = asNonEmptyString(req.body.patientName);
      if (!v) return res.status(400).json({ error: "patientName must be a non-empty string" });
      data.patientName = v;
    }
    if (req.body?.patientAge !== undefined) {
      const v = asIntInRange(req.body.patientAge, 0, 130);
      if (v === null) return res.status(400).json({ error: "patientAge must be a valid integer (0-130)" });
      data.patientAge = v;
    }
    if (req.body?.clinicalNotes !== undefined) {
      if (typeof req.body.clinicalNotes !== "string") return res.status(400).json({ error: "clinicalNotes must be a string" });
      data.clinicalNotes = req.body.clinicalNotes;
    }
    if (req.body?.diagnosis !== undefined) {
      const v = asNonEmptyString(req.body.diagnosis);
      if (!v) return res.status(400).json({ error: "diagnosis must be a non-empty string" });
      data.diagnosis = v;
    }
    if (req.body?.prescription !== undefined) {
      if (typeof req.body.prescription !== "string") return res.status(400).json({ error: "prescription must be a string" });
      data.prescription = req.body.prescription;
    }

    const updated = await prisma.consultation.update({
      where: { id },
      data,
      include: { user: { select: { email: true, role: true } } }, // ✅ role ajouté
    });

    return res.json(updated);
  } catch (err) {
    console.error("PATCH CONSULT ERROR:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * DELETE by id (owner ou admin)
 */
app.delete("/consultations/:id", async (req: AuthedRequest, res) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const role = req.user!.role;

    const row = await prisma.consultation.findUnique({ where: { id } });
    if (!row) return res.status(404).json({ error: "Not found" });

    const canDelete = role === "admin" || row.userId === userId;
    if (!canDelete) return res.status(403).json({ error: "Forbidden (not owner)" });

    await prisma.consultation.delete({ where: { id } });
    return res.status(204).send();
  } catch (err) {
    console.error("DELETE CONSULT ERROR:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.listen(env.PORT, () => {
  console.log(`API: http://localhost:${env.PORT}`);
});
