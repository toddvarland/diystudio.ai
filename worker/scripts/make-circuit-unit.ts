import { guardFixPlan, localFixPlan, userReplacedSlots } from "../src/makeCircuit.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

const bothReplaced = localFixPlan({
  projectGoal: "ESPHome Midea XYE",
  components: {
    esp32: { name: "Huzzah32 Feather", userReplaced: true, specs: { logicVoltage: "3.3V" } },
    max485: { name: "TTL to RS485 UART Level Converter", userReplaced: true, specs: { logicVoltage: "5V" } },
  },
});
assert(bothReplaced.source === "Local Circuit Guide", "offline plan must use the local guide");
assert(bothReplaced.replaceComponents.length === 0, "user-replaced slots must not be replaced");
assert(bothReplaced.preservedSlots.includes("esp32") && bothReplaced.preservedSlots.includes("max485"), "both replaced slots must be preserved");
assert(bothReplaced.addComponents.some((item) => item.id === "level-shifter"), "locked 3.3 V and 5 V parts need a level shifter");
assert(bothReplaced.wires.some((wire) => wire.from === "shift.hv1" || wire.to === "shift.hv1"), "shifted UART must use the helper pins");

const onlyEsp = localFixPlan({
  components: {
    esp32: { name: "Huzzah32 Feather", userReplaced: true, specs: { logicVoltage: "3.3V" } },
    max485: { name: "MAX485", userReplaced: false, specs: { logicVoltage: "5V" } },
  },
});
assert(!onlyEsp.replaceComponents.some((item) => item.slot === "esp32"), "replaced ESP32 must stay out of replaceComponents");
assert(onlyEsp.replaceComponents.some((item) => item.slot === "max485" && item.name.includes("MAX3485")), "untouched 5 V MAX485 can become MAX3485");
assert(onlyEsp.preservedSlots.includes("esp32"), "replaced ESP32 must be listed as preserved");

const stripped = guardFixPlan(
  {
    summary: "bad plan",
    preservedSlots: [],
    addComponents: [],
    replaceComponents: [
      { slot: "esp32", name: "Other ESP32", reason: "no", specs: {} },
      { slot: "led", name: "green LED", reason: "ok", specs: { ledColor: "green" } },
    ],
    wires: [],
    source: "OpenAI AI Guide",
  },
  { esp32: { name: "Huzzah32 Feather", userReplaced: true } },
);
assert(!stripped.replaceComponents.some((item) => item.slot === "esp32"), "guardrail must drop a replacement of a user-replaced slot");
assert(stripped.replaceComponents.some((item) => item.slot === "led"), "unlocked slots may still be replaced");
assert(userReplacedSlots({ esp32: { userReplaced: true } }).includes("esp32"), "userReplaced flag must lock the slot");

const withoutLed = localFixPlan({
  removed: ["led", "resistor"],
  components: {
    esp32: { name: "Huzzah32 Feather", userReplaced: true, specs: { logicVoltage: "3.3V" } },
  },
});
assert(!withoutLed.wires.some((wire) => wire.from.startsWith("led") || wire.to.startsWith("led") || wire.from.startsWith("res") || wire.to.startsWith("res")), "removed LED and resistor pins must not be wired");
assert(!withoutLed.replaceComponents.some((item) => item.slot === "resistor"), "a removed resistor must not be replaced");

console.log("make circuit unit ok");
