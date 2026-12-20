import { classifyProduct, pageLooksUnusable } from "../src/identify.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

assert(
  pageLooksUnusable("Amazon.com", "", "Type the characters you see in this image"),
  "captcha page must be unusable",
);
assert(pageLooksUnusable("Amazon.com", "", ""), "generic Amazon title must be unusable");
assert(
  !pageLooksUnusable(
    "Amazon.com: HiLetgo 5pcs TTL to RS485 UART Level Converter with Automatic Flow Control : Electronics",
    "Buy HiLetgo TTL to RS485",
    "product",
  ),
  "real Amazon product title must stay usable",
);

const rs485 = classifyProduct("HiLetgo 5pcs TTL to RS485 UART Level Converter with Automatic Flow Control");
assert(rs485?.slot === "max485", "RS-485 converter must classify as max485");
assert(classifyProduct("https://www.amazon.com/dp/B082Y19KV9") === null, "bare ASIN URL must not invent a slot");

console.log("identify unit ok");
