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
  lastEvent?: { type: string; at: string; detail?: Record<string, unknown> };
}

export interface GuideProject {
  slug: string;
  title: string;
  summary: string;
  hardware: string;
  tags: string[];
  maker?: string;
  sourceUrl?: string;
  hasBenchSimulator: boolean;
}

export interface StepDef {
  id: string;
  phase: Phase;
  title: string;
  instruction: string;
  requiredGates: string[];
}

export interface CircuitReport {
  mistakes: string[];
  ledLit: boolean;
  ledSafe: boolean;
  max485Safe: boolean;
  xyeSafe: boolean;
  faults: string[];
}
