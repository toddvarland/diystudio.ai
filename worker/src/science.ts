import type { Depth } from "./types";

export const SCIENCE: Record<
  string,
  { title: string; prediction: string; hint: string; plain: string; practical: string; deep: string }
> = {
  "led-current": {
    title: "Why the LED needs a resistor",
    prediction: "If GPIO2 is 3.3 V and the LED drops about 2 V, what limits the leftover voltage?",
    hint: "A GPIO pin is a voltage source with almost no built-in current limit.",
    plain:
      "The resistor is a bottleneck. Without it, the LED and the ESP32 pin try to pass more current than they can survive.",
    practical:
      "Ohm's law: I = V / R. About 3.3 V minus a 2 V LED drop leaves 1.3 V across 220 Ω, so I ≈ 6 mA. That is bright enough and safe for a GPIO.",
    deep:
      "An LED is a diode: once forward voltage is reached, current rises steeply. The series resistor sets the operating point on that curve. A GPIO is a CMOS driver with a small on-resistance; it is not a current source. Excess current heats the junction and can exceed the pin's absolute maximum.",
  },
  "led-polarity": {
    title: "LED polarity",
    prediction: "What should happen if the LED is in backwards?",
    hint: "A diode conducts in one direction.",
    plain: "The long leg is the anode. Current must enter the anode and leave the cathode, toward GND.",
    practical:
      "Forward bias lights the LED. Reverse bias blocks current, so the LED stays dark. The resistor still belongs in series either way.",
    deep:
      "The PN junction conducts when the P-side anode is more positive than the N-side cathode by about the forward voltage. Reverse bias widens the depletion region and only a tiny leakage current flows, so no useful light is emitted.",
  },
  "logic-levels": {
    title: "Why 3.3 V, not 5 V, into the ESP32",
    prediction: "A classic MAX485 board can run at 5 V. Why is that risky for an ESP32 RX pin?",
    hint: "ESP32 GPIO pins are 3.3 V devices.",
    plain:
      "This dry-run powers the MAX485 from 3.3 V so its RO pin talks at a voltage the ESP32 expects.",
    practical:
      "If the module runs at 5 V, RO can swing near 5 V. ESP32 pins are not 5 V tolerant. Use 3.3 V, or a divider / series resistor if a 5 V module is unavoidable.",
    deep:
      "ESP32 GPIO absolute maximum is typically 3.6 V. A 5 V CMOS output can inject current through the pin's ESD diodes into the 3.3 V rail, stressing the pad and nearby circuitry even if the pin appears to still toggle.",
  },
  "uart-crossover": {
    title: "UART TX and RX cross",
    prediction: "Should the ESP32 TX pin land on the adapter's TX pin?",
    hint: "One side talks, the other side listens.",
    plain: "Transmit goes to receive. GPIO17 (TX) meets DI. GPIO16 (RX) meets RO.",
    practical:
      "UART is point-to-point and asynchronous. Each side's transmitter must feed the other side's receiver. Crossing TX to TX leaves both ends driving and neither listening.",
    deep:
      "UART frames bits with a start bit, data bits, and a stop bit at 4800 baud for XYE. The receiver samples the line relative to its own clock. If both transmitters share a wire, the idle-high levels fight and no valid start bit is seen.",
  },
  "rs485-differential": {
    title: "What A and B carry",
    prediction: "Why does RS-485 use two wires instead of one data wire and ground?",
    hint: "The receiver looks at the difference between A and B.",
    plain: "A and B are a pair. The indoor unit reads the voltage between them, which shrugs off a lot of electrical noise.",
    practical:
      "MAX485 turns UART into a differential pair. A is non-inverting, B is inverting. XYE uses that pair at 4800 baud. DE/RE tells the chip when to talk versus listen.",
    deep:
      "A differential receiver subtracts B from A, so noise that hits both wires equally cancels. Half-duplex RS-485 shares one pair: DE high enables the driver, RE low enables the receiver. Leaving DE/RE floating makes the bus direction undefined.",
  },
  "hvac-isolation": {
    title: "Why the indoor unit must be isolated",
    prediction: "The XYE terminals are low-voltage signals. Why still unplug the unit?",
    hint: "The XYE header sits inside a mains appliance.",
    plain:
      "The data wires are low voltage. The box around them is not. Unplug the unit or switch the breaker off before you open it.",
    practical:
      "Isolation means the indoor unit is dark and cannot start a compressor or fan while your hands are near the control board. Confirm that yourself. The guide will not skip this gate.",
    deep:
      "Mains voltage can remain on input terminals, filter capacitors, and the outdoor interconnect even when the front panel looks idle. XYE is an RS-485 control bus, but it is routed beside mains circuitry. Treat the enclosure as live until isolation is confirmed.",
  },
};

export function explain(topic: string, depth: Depth) {
  const entry = SCIENCE[topic] ?? SCIENCE["led-current"];
  return {
    topic,
    title: entry.title,
    prediction: entry.prediction,
    hint: entry.hint,
    depth,
    text: entry[depth],
  };
}
