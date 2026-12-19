export type Phase =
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
  lastEvent?: { type: string; at: string; detail?: Record<string, unknown> };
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
