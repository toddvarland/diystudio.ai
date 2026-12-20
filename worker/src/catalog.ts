import { STEPS as MIDEA_STEPS } from "./project.ts";
import { QUIZ } from "./quiz.ts";
import { SCIENCE } from "./science.ts";

export interface GuideQuestion {
  id: string;
  prompt: string;
  chips: string[];
}

export interface GuideGate {
  id: string;
  label: string;
}

export interface GuideStep {
  id: string;
  phase: "preflight" | "safety" | "bom" | "build" | "complete";
  title: string;
  instruction: string;
  requiredGates: string[];
}

export interface ScienceEntry {
  title: string;
  prediction: string;
  hint: string;
  plain: string;
  practical: string;
  deep: string;
}

export interface QuizItem {
  id: string;
  prompt: string;
  kind: "choice" | "short";
  choices?: string[];
  answer: string;
  accept?: string[];
  hint: string;
  explain: string;
  safety?: boolean;
}

export interface GuideProject {
  slug: string;
  title: string;
  summary: string;
  maker: string;
  goal: string;
  tags: string[];
  hardware: string;
  sourceUrl: string;
  hasBenchSimulator: boolean;
  greeting: string;
  questions: GuideQuestion[];
  gates: GuideGate[];
  steps: GuideStep[];
  science: Record<string, ScienceEntry>;
  quiz: QuizItem[];
}

const MIDEA_PATH_CHIPS = [
  "Virtual dry-run first",
  "Build step-by-step",
  "Plan parts / BOM",
  "Learn the underlying science",
];

const PLAN_PATH_CHIPS = [
  "Walk the guided plan first",
  "Build step-by-step",
  "Plan parts / BOM",
  "Learn the underlying science",
];

export const DEFAULT_PROJECT = "esphome-midea-xye";

export const CATALOG: Record<string, GuideProject> = {
  "esphome-midea-xye": {
    slug: "esphome-midea-xye",
    title: "ESPHome Midea XYE",
    summary: "ESPHome component for local control of Midea air conditioners over the XYE RS-485 bus.",
    maker: "HomeOps",
    goal: "control",
    tags: ["home automation", "ESPHome", "HVAC", "local-first", "Home Assistant"],
    hardware: "ESP8266 or ESP32 plus an RS-485 adapter, wired to the indoor unit XYE/CCM bus.",
    sourceUrl: "https://github.com/HomeOps/ESPHome-Midea-XYE",
    hasBenchSimulator: true,
    greeting:
      "You opened ESPHome Midea XYE. This card is about local control of a Midea air conditioner over the XYE RS-485 bus, using an ESP8266 or ESP32 and an RS-485 adapter. The indoor unit is mains equipment, so the first hardware work stays on a low-voltage bench.",
    questions: [
      {
        id: "outcome",
        prompt: "What do you want from this Midea XYE project?",
        chips: [
          "Local Home Assistant control",
          "Bench-test the ESP32 and RS-485 adapter first",
          "Understand the XYE bus before buying parts",
        ],
      },
      {
        id: "readiness",
        prompt: "What experience and parts do you already have?",
        chips: [
          "First electronics build",
          "I have an ESP32 and some jumpers",
          "I already have an RS-485 adapter",
        ],
      },
      {
        id: "path",
        prompt: "How do you want to start?",
        chips: MIDEA_PATH_CHIPS,
      },
    ],
    gates: [
      {
        id: "understand-hvac-mains",
        label: "I understand the indoor unit has mains voltage and this dry-run stays on the bench until isolation is confirmed.",
      },
      {
        id: "bench-usb-only",
        label: "I will power the ESP32 from USB only during bench wiring.",
      },
      {
        id: "ac-isolated",
        label: "The air conditioner is unplugged or its breaker is off, and the indoor unit is dark.",
      },
    ],
    steps: MIDEA_STEPS,
    science: SCIENCE,
    quiz: QUIZ,
  },
  "car-audio-diagnosis": {
    slug: "car-audio-diagnosis",
    title: "Diagnosing a car from a recording",
    summary: "Claude's spectrogram of a two-minute throbbing-sound recording. A mechanic confirmed it.",
    maker: "u/poetry_in_shm",
    goal: "extend-life",
    tags: ["vehicle"],
    hardware: "A phone or recorder, a two-minute cabin recording, and a spectrogram or AI analysis. No vehicle electronics are opened.",
    sourceUrl:
      "https://www.tomshardware.com/tech-industry/artificial-intelligence/car-owner-uses-claude-to-diagnose-car-problem-from-2-minute-audio-recording-ai-identifies-odd-throbbing-sound-qualified-mechanic-confirms-claudes-spectrogram-analysis-diagnosis",
    hasBenchSimulator: false,
    greeting:
      "You opened Diagnosing a car from a recording. This card is a right-to-repair diagnosis: a driver recorded a throbbing sound, Claude read the spectrogram, and a mechanic confirmed a rear wheel bearing. The work is observation and analysis, not opening the car's electronics.",
    questions: [
      {
        id: "outcome",
        prompt: "What do you want to do with this diagnosis card?",
        chips: [
          "Diagnose a sound on my own car",
          "Learn the spectrogram method",
          "Plan a safe recording and mechanic check",
        ],
      },
      {
        id: "readiness",
        prompt: "What do you already have?",
        chips: [
          "I can record audio on my phone",
          "I already have a recording",
          "I want the method before I record anything",
        ],
      },
      {
        id: "path",
        prompt: "How do you want to start?",
        chips: PLAN_PATH_CHIPS,
      },
    ],
    gates: [
      {
        id: "no-driving-record",
        label: "I will not record or watch a screen while I am driving. A passenger records, or the car is parked.",
      },
      {
        id: "mechanic-confirm",
        label: "I understand an AI spectrogram is a clue, not a repair authorization. A qualified mechanic confirms safety-critical faults.",
      },
    ],
    steps: [
      {
        id: "safety",
        phase: "safety",
        title: "Safety briefing",
        instruction: "Do not record while driving. Treat the AI result as a clue for a mechanic, not a finished diagnosis.",
        requiredGates: ["no-driving-record", "mechanic-confirm"],
      },
      {
        id: "plan",
        phase: "bom",
        title: "Plan the recording",
        instruction: "Use a phone recorder. Capture about two minutes of the symptom at a steady speed, with a passenger if the car is moving.",
        requiredGates: ["no-driving-record", "mechanic-confirm"],
      },
      {
        id: "capture",
        phase: "build",
        title: "Capture the sound",
        instruction: "Record the throbbing or noise in the condition where it appears. Note speed, road, and whether the sound changes in a turn.",
        requiredGates: ["no-driving-record", "mechanic-confirm"],
      },
      {
        id: "analyze",
        phase: "build",
        title: "Read the spectrogram",
        instruction: "Look for a repeating low-frequency throb. On this card, that pattern pointed to a rear wheel bearing. Compare with the source write-up.",
        requiredGates: ["no-driving-record", "mechanic-confirm"],
      },
      {
        id: "confirm",
        phase: "build",
        title: "Confirm with a mechanic",
        instruction: "Take the recording and the suspected cause to a qualified mechanic before replacing parts or driving on a suspect bearing.",
        requiredGates: ["no-driving-record", "mechanic-confirm"],
      },
      {
        id: "complete",
        phase: "complete",
        title: "Diagnosis plan complete",
        instruction: "You have a safe recording plan, a spectrogram reading path, and a mechanic confirmation step. Science and Quiz Me are optional.",
        requiredGates: ["no-driving-record", "mechanic-confirm"],
      },
    ],
    science: {
      "sound-spectrum": {
        title: "What a spectrogram shows",
        prediction: "If a wheel bearing throbs once per wheel turn, where would that energy sit on a spectrogram?",
        hint: "A spectrogram plots frequency against time.",
        plain: "A spectrogram is a picture of a sound: time across, pitch up, loudness as brightness. A repeating throb makes a repeating stripe.",
        practical: "Wheel-bearing faults often rise with road speed. If the stripe spacing tracks vehicle speed, the source is more likely rotating hardware than the engine idle.",
        deep: "A short-time Fourier transform slices the recording into windows and measures energy in each frequency bin. Periodic impacts from a damaged bearing modulate broadband noise at the wheel rotation rate and its harmonics.",
      },
      "bearing-clue": {
        title: "Why a mechanic still confirms it",
        prediction: "Can a spectrogram prove a bearing is unsafe to drive on?",
        hint: "Audio is evidence, not a load test.",
        plain: "The recording can suggest a rear wheel bearing. It cannot measure play, heat, or whether the wheel is safe.",
        practical: "A mechanic checks lift play, roughness, and related parts. Replacing a bearing from audio alone can miss a tire, CV, or brake fault with a similar sound.",
        deep: "Bearing defects create impulsive vibration that the cabin microphone hears after the suspension path filters it. That transfer path changes with load and road, so classification from one clip stays probabilistic.",
      },
    },
    quiz: [
      {
        id: "car-q1",
        prompt: "Who should make the recording if the symptom only appears while driving?",
        kind: "choice",
        choices: ["The driver, while steering", "A passenger, or record only when parked if that still captures the sound", "Nobody, skip straight to replacing the bearing", "A phone mounted in the driver's hand"],
        answer: "A passenger, or record only when parked if that still captures the sound",
        hint: "The driver should keep their eyes on the road.",
        explain: "Recording while driving is a distraction. A passenger records, or you find a safe parked test if that still reproduces the sound.",
        safety: true,
      },
      {
        id: "car-q2",
        prompt: "What did the spectrogram on this card help identify?",
        kind: "choice",
        choices: ["A rear wheel bearing", "A dead 12 V battery", "A clogged cabin filter", "A failed XYE bus"],
        answer: "A rear wheel bearing",
        hint: "A mechanic confirmed the AI reading the next day.",
        explain: "Claude's spectrogram pointed to a rear wheel bearing, and a mechanic confirmed it.",
      },
      {
        id: "car-q3",
        prompt: "Why is an AI spectrogram not the last word?",
        kind: "short",
        answer: "a mechanic still needs to confirm it",
        accept: ["mechanic", "confirm", "not safe", "clue", "inspect"],
        hint: "Audio cannot measure play or heat.",
        explain: "The spectrogram is a clue. A qualified mechanic confirms a safety-critical fault before parts are replaced.",
      },
    ],
  },
  lawnbreak: {
    slug: "lawnbreak",
    title: "Lawnbreak",
    summary: "Replaced a Rain Bird sprinkler's cloud-tied Wi-Fi module with local-first hardware, firmware and app.",
    maker: "Nicholas Page",
    goal: "control",
    tags: ["irrigation", "home automation", "ESP32/ESPHome", "PCB", "right-to-repair", "local-first", "Home Assistant"],
    hardware: "Rain Bird ESP-Me3 controller, LNK2 Wi-Fi module replacement, ESP32/ESPHome, custom PCB, Home Assistant.",
    sourceUrl: "https://blog.nickpage.tech/post/2026-12-06-replaced-my-sprinkler-controllers-cloud-dongle-with-claude",
    hasBenchSimulator: false,
    greeting:
      "You opened Lawnbreak. This card replaces a Rain Bird LNK2 cloud Wi-Fi module on an ESP-Me3 controller with local ESP32/ESPHome hardware, a custom PCB, and Home Assistant. The irrigation controller is powered equipment, so isolation comes before opening it.",
    questions: [
      {
        id: "outcome",
        prompt: "What do you want from Lawnbreak?",
        chips: [
          "Local Home Assistant control of the sprinkler",
          "Replace the cloud LNK2 dongle",
          "Understand the hardware before soldering",
        ],
      },
      {
        id: "readiness",
        prompt: "What experience and parts do you already have?",
        chips: [
          "First soldering project",
          "I have an ESP32 and can flash ESPHome",
          "I already have the controller open notes and a PCB plan",
        ],
      },
      {
        id: "path",
        prompt: "How do you want to start?",
        chips: PLAN_PATH_CHIPS,
      },
    ],
    gates: [
      {
        id: "controller-unpowered",
        label: "The Rain Bird controller is unplugged or its power is off before I open the enclosure.",
      },
      {
        id: "no-mains-guess",
        label: "I will not guess mains or valve wiring. I will follow the project sources and stop if a pinout is unclear.",
      },
    ],
    steps: [
      {
        id: "safety",
        phase: "safety",
        title: "Safety briefing",
        instruction: "Unplug the irrigation controller before opening it. Do not invent pinouts for the LNK2 bay or valve wiring.",
        requiredGates: ["controller-unpowered", "no-mains-guess"],
      },
      {
        id: "plan",
        phase: "bom",
        title: "Plan parts",
        instruction: "This card uses local ESP32/ESPHome hardware, a replacement PCB, and Home Assistant. Read the Lawnbreak write-up and source links before ordering.",
        requiredGates: ["controller-unpowered", "no-mains-guess"],
      },
      {
        id: "inspect",
        phase: "build",
        title: "Inspect the LNK2 bay",
        instruction: "With power off, identify the LNK2 module and the connector it uses. Photograph labels. Do not force a board that does not match.",
        requiredGates: ["controller-unpowered", "no-mains-guess"],
      },
      {
        id: "local-firmware",
        phase: "build",
        title: "Prepare local firmware",
        instruction: "Flash the local firmware path from the project sources. Confirm Home Assistant can see the device before relying on irrigation schedules.",
        requiredGates: ["controller-unpowered", "no-mains-guess"],
      },
      {
        id: "fit-check",
        phase: "build",
        title: "Fit and restore power",
        instruction: "Seat the replacement only after the connector and firmware checks pass. Restore power, then confirm local control before leaving schedules unattended.",
        requiredGates: ["controller-unpowered", "no-mains-guess"],
      },
      {
        id: "complete",
        phase: "complete",
        title: "Local-control plan complete",
        instruction: "You have a safety-gated plan for replacing the cloud dongle. Science and Quiz Me are optional.",
        requiredGates: ["controller-unpowered", "no-mains-guess"],
      },
    ],
    science: {
      "local-control": {
        title: "Why replace the cloud dongle",
        prediction: "What stops working if the vendor cloud or the LNK2 module goes away?",
        hint: "The original module is a cloud Wi-Fi dongle.",
        plain: "The LNK2 ties the sprinkler to a cloud service. A local replacement lets Home Assistant talk to the controller on your own network.",
        practical: "Local control means schedules and status stay available if the vendor cloud is down. The ESP32 speaks the controller's local protocol instead of the cloud API.",
        deep: "The LNK2 is a protocol bridge: local controller bus on one side, cloud Wi-Fi session on the other. Replacing it means re-implementing the local side and exposing a local API, which is what the Lawnbreak firmware and Home Assistant path do.",
      },
      "isolation": {
        title: "Why the controller must be unpowered",
        prediction: "The LNK2 bay looks like a small module slot. Why unplug the whole controller?",
        hint: "Irrigation controllers switch valve power.",
        plain: "The module slot sits inside a powered controller that also switches sprinkler valves. Unplug it before you open the case.",
        practical: "Valve outputs and the controller supply can still be live when the Wi-Fi light is off. Isolation means the unit is unplugged or its power is off, confirmed by you.",
        deep: "ESP-Me class controllers combine a low-voltage logic board with valve drive circuits. Opening the enclosure exposes both. Treat the chassis as powered until the supply is disconnected.",
      },
    },
    quiz: [
      {
        id: "lawn-q1",
        prompt: "When is it acceptable to open the Rain Bird controller?",
        kind: "choice",
        safety: true,
        choices: [
          "Whenever the Wi-Fi light is off",
          "After the controller is unplugged or its power is off",
          "If the AI coach says the photo looks fine",
          "While a zone is watering, to see live current",
        ],
        answer: "After the controller is unplugged or its power is off",
        hint: "The controller switches valve power.",
        explain: "Isolation is a hard gate. Unplug the controller or switch its power off before opening it.",
      },
      {
        id: "lawn-q2",
        prompt: "What does Lawnbreak replace?",
        kind: "choice",
        choices: [
          "The Rain Bird LNK2 cloud Wi-Fi module",
          "The entire ESP-Me3 valve bank",
          "The Midea XYE adapter",
          "A car wheel bearing",
        ],
        answer: "The Rain Bird LNK2 cloud Wi-Fi module",
        hint: "The card is about a cloud-tied dongle.",
        explain: "Lawnbreak is a plug-in local replacement for the LNK2 Wi-Fi module.",
      },
      {
        id: "lawn-q3",
        prompt: "What would happen if you guessed a pinout that the sources do not confirm?",
        kind: "short",
        answer: "you could damage the controller or wire it unsafely",
        accept: ["damage", "unsafe", "wrong", "stop", "brick"],
        hint: "The guide must not invent pinouts.",
        explain: "If the sources do not cover a pin, stop and check the project write-up. Do not improvise controller wiring.",
      },
    ],
  },
};

export function resolveProject(slug?: string | null): GuideProject {
  if (slug && CATALOG[slug]) return CATALOG[slug];
  return CATALOG[DEFAULT_PROJECT];
}

export function allGateIds(): string[] {
  return [...new Set(Object.values(CATALOG).flatMap((project) => project.gates.map((gate) => gate.id)))];
}

export function pathStartStep(project: GuideProject, path: string): string {
  const normalized = path.toLowerCase();
  if (project.hasBenchSimulator) {
    if (normalized.includes("bom") || normalized.includes("parts")) return "safety";
    if (normalized.includes("science")) return "safety";
    return "preflight";
  }
  if (normalized.includes("bom") || normalized.includes("parts")) return "safety";
  return "safety";
}
