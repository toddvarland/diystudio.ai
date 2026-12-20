import { SCHEMA_STATEMENTS } from "./schema";
import type { CircuitState, GameState, SessionRow } from "./types";
import { DEFAULT_PROJECT, resolveProject } from "./catalog";

const STARTING_CREDITS = 100;

export async function ensureSchema(db: D1Database): Promise<void> {
  for (const sql of SCHEMA_STATEMENTS) {
    await db.prepare(sql).run();
  }
}

export function emptyCircuit(): CircuitState {
  return { placed: [], wires: [], usbPowered: false, acMarkedLive: false };
}

export function emptyGameState(sessionId: string, credits = STARTING_CREDITS, projectSlug = DEFAULT_PROJECT): GameState {
  const project = resolveProject(projectSlug);
  return {
    sessionId,
    projectSlug: project.slug,
    phase: "intake",
    stepId: "intake",
    skill: "first-build",
    credits,
    confirmedGates: [],
    circuit: emptyCircuit(),
    mistakes: [],
    ledLit: false,
    intake: {},
    scienceUnlocked: false,
  };
}

export async function createSession(db: D1Database, skill = "first-build", projectSlug = DEFAULT_PROJECT): Promise<GameState> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const state = emptyGameState(id, STARTING_CREDITS, projectSlug);
  state.skill = skill;
  await db
    .prepare(
      `INSERT INTO sessions (id, project_slug, phase, step_id, skill, credits, game_state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, state.projectSlug, state.phase, state.stepId, skill, STARTING_CREDITS, JSON.stringify(state), now, now)
    .run();
  await appendLedger(db, id, "grant", STARTING_CREDITS, STARTING_CREDITS, "local prototype starting balance");
  await recordEvent(db, id, "session-created", { skill, projectSlug: state.projectSlug });
  return state;
}

export async function getSession(db: D1Database, id: string): Promise<SessionRow | null> {
  return db.prepare("SELECT * FROM sessions WHERE id = ?").bind(id).first<SessionRow>();
}

export async function saveState(db: D1Database, state: GameState): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `UPDATE sessions SET phase = ?, step_id = ?, skill = ?, credits = ?, game_state = ?, updated_at = ? WHERE id = ?`,
    )
    .bind(state.phase, state.stepId, state.skill, state.credits, JSON.stringify(state), now, state.sessionId)
    .run();
}

export async function confirmedGates(db: D1Database, sessionId: string): Promise<string[]> {
  const result = await db.prepare("SELECT gate_id FROM gates WHERE session_id = ?").bind(sessionId).all<{ gate_id: string }>();
  return (result.results ?? []).map((row) => row.gate_id);
}

export async function confirmGate(db: D1Database, sessionId: string, gateId: string): Promise<void> {
  await db
    .prepare("INSERT OR IGNORE INTO gates (session_id, gate_id, confirmed_at) VALUES (?, ?, ?)")
    .bind(sessionId, gateId, new Date().toISOString())
    .run();
}

export async function recordEvent(
  db: D1Database,
  sessionId: string,
  kind: string,
  payload: Record<string, unknown>,
): Promise<void> {
  await db
    .prepare("INSERT INTO events (session_id, kind, payload, created_at) VALUES (?, ?, ?, ?)")
    .bind(sessionId, kind, JSON.stringify(payload), new Date().toISOString())
    .run();
}

export async function appendLedger(
  db: D1Database,
  sessionId: string,
  kind: string,
  amount: number,
  balanceAfter: number,
  reason: string,
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO ledger (session_id, kind, amount, balance_after, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(sessionId, kind, amount, balanceAfter, reason, new Date().toISOString())
    .run();
}

export async function ledgerBalance(db: D1Database, sessionId: string): Promise<number> {
  const row = await db
    .prepare("SELECT COALESCE(SUM(amount), 0) AS balance FROM ledger WHERE session_id = ?")
    .bind(sessionId)
    .first<{ balance: number }>();
  return Number(row?.balance ?? 0);
}

export async function listLedger(db: D1Database, sessionId: string) {
  const result = await db
    .prepare("SELECT kind, amount, balance_after, reason, created_at FROM ledger WHERE session_id = ? ORDER BY id")
    .bind(sessionId)
    .all();
  return result.results ?? [];
}

export async function saveQuizAttempt(
  db: D1Database,
  sessionId: string,
  questionId: string,
  answer: string,
  correct: boolean,
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO quiz_attempts (session_id, question_id, answer, correct, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(sessionId, questionId, answer, correct ? 1 : 0, new Date().toISOString())
    .run();
}

export async function saveMastery(db: D1Database, sessionId: string, score: number, total: number): Promise<void> {
  await db
    .prepare(
      `INSERT INTO quiz_mastery (session_id, score, total, completed_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET score = excluded.score, total = excluded.total, completed_at = excluded.completed_at`,
    )
    .bind(sessionId, score, total, new Date().toISOString())
    .run();
}

export async function getMastery(db: D1Database, sessionId: string) {
  return db.prepare("SELECT score, total, completed_at FROM quiz_mastery WHERE session_id = ?").bind(sessionId).first();
}
