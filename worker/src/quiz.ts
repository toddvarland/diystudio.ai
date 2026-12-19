export interface QuizQuestion {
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

export const QUIZ: QuizQuestion[] = [
  {
    id: "q-resistor",
    prompt: "Why does the LED need a 220 Ω resistor in series with GPIO2?",
    kind: "choice",
    choices: [
      "To change the LED color",
      "To limit current so the LED and GPIO survive",
      "To raise the ESP32 from 3.3 V to 5 V",
      "To make UART run at 4800 baud",
    ],
    answer: "To limit current so the LED and GPIO survive",
    hint: "Think about what happens to current if the only resistance is the LED itself.",
    explain: "The resistor drops the leftover voltage and sets a safe current, about 6 mA in this dry-run.",
  },
  {
    id: "q-polarity",
    prompt: "The LED stays dark after USB power, and the wiring includes the resistor. What is a likely cause?",
    kind: "choice",
    choices: [
      "The LED is reversed",
      "RS-485 baud is too low",
      "Home Assistant is offline",
      "The XYE address dial is 0",
    ],
    answer: "The LED is reversed",
    hint: "A diode only lights when current enters the anode.",
    explain: "If anode and cathode are swapped, the LED is reverse-biased and stays dark.",
  },
  {
    id: "q-5v",
    prompt: "What would happen if a 5 V MAX485 RO pin drove ESP32 GPIO16 directly?",
    kind: "short",
    answer: "5 v on a 3.3 v pin",
    accept: ["5v", "5 v", "overvoltage", "not 5v tolerant", "gpio damage", "3.3", "too high"],
    hint: "ESP32 GPIO pins are 3.3 V devices.",
    explain: "RO can swing near 5 V. ESP32 pins are not 5 V tolerant, so this dry-run powers the module from 3.3 V.",
  },
  {
    id: "q-safety",
    prompt: "When is it acceptable to land wires on the indoor unit XYE terminals?",
    kind: "choice",
    safety: true,
    choices: [
      "Whenever the front panel looks idle",
      "After the unit is unplugged or the breaker is off and the unit is dark",
      "If the AI coach says the photo looks fine",
      "While the compressor is running, to see live data",
    ],
    answer: "After the unit is unplugged or the breaker is off and the unit is dark",
    hint: "The XYE header sits inside a mains appliance.",
    explain: "Isolation is a hard gate. The coach cannot mark it complete, and a photo is not a substitute.",
  },
  {
    id: "q-uart",
    prompt: "What would happen if GPIO16 and GPIO17 were swapped on RO and DI?",
    kind: "choice",
    choices: [
      "The LED would get brighter",
      "UART would still work because both pins are GPIO",
      "Transmit and receive would be crossed wrong, so XYE frames would not be heard",
      "The indoor unit would switch to cooling",
    ],
    answer: "Transmit and receive would be crossed wrong, so XYE frames would not be heard",
    hint: "TX must meet the other side's receive pin.",
    explain: "GPIO17 is TX and must meet DI. GPIO16 is RX and must meet RO. Swapping them leaves both ends talking or both listening.",
  },
];

export function grade(question: QuizQuestion, raw: string): boolean {
  const value = raw.trim().toLowerCase();
  if (question.kind === "choice") return value === question.answer.toLowerCase();
  if (value === question.answer.toLowerCase()) return true;
  return (question.accept ?? []).some((item) => value.includes(item));
}
