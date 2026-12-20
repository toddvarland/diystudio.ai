export type Phase =
  | "intake"
  | "preflight"
  | "safety"
  | "bom"
  | "build"
  | "complete"
  | "science"
  | "quiz"
  | "wrapup";

export type Depth = "plain" | "practical" | "deep";

export interface Wire {
  id: string;
  from: string;
  to: string;
}

export interface CircuitState {
  placed: string[];
  wires: Wire[];
  usbPowered: boolean;
  acMarkedLive: boolean;
  autoDirection?: boolean;
}

export interface GameState {
  sessionId: string;
  projectSlug: string;
  phase: Phase;
  stepId: string;
  skill: string;
  credits: number;
  confirmedGates: string[];
  circuit: CircuitState;
  mistakes: string[];
  ledLit: boolean;
  intake: Record<string, string>;
  scienceUnlocked: boolean;
  components?: Record<string, unknown>;
  layout?: Record<string, { x: number; z: number; rot: number }>;
  dualBoard?: boolean;
  helpers?: unknown[];
  removed?: string[];
  lastEvent?: GameEvent;
}

export interface GameEvent {
  type: string;
  at: string;
  detail?: Record<string, unknown>;
}

export interface Env {
  DB: D1Database;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_BRIDGE_URL?: string;
  OLLAMA_BASE_URL?: string;
  LLM_MODEL?: string;
}

export interface SessionRow {
  id: string;
  project_slug: string;
  phase: Phase;
  step_id: string;
  skill: string;
  credits: number;
  game_state: string;
  created_at: string;
  updated_at: string;
}
