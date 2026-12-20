# Local guide prototype

This branch adds a local-first dry-run of the DIY Studio AI Guide. It runs on a Mac Mini with **$0 cloud hosting and no database account**.

The static Astro site is unchanged in purpose. The prototype lives at:

- http://localhost:4321/guide-prototype/
- http://localhost:4321/guide/esphome-midea-xye/

The starter project is **ESPHome Midea XYE**, the electronics build already in this repo. After the card intake, the virtual dry-run opens a Three.js home electronics lab. A full-size solderless breadboard is the base of the bench, and the ESP32, LED, 220 Ω resistor, and MAX485 adapter plug into it. The indoor unit stays behind hard safety gates. Drag to orbit, scroll to zoom, and use the camera preset buttons if you get lost. **Expand Lab** fills most of the tab; **Esc** exits. **Add Wiring** lets you click two pins or pick a prepared jumper set. **Replace Component** swaps the ESP32, MAX485, resistor, or LED from a product URL or an attached photo. **Remove Component** lifts a part and its wires off the breadboard without moving the rest. **Restore** puts a removed core part back. **Models** picks an OpenAI or Anthropic Claude model for coaching, URL identification, photo identification, and Make Circuit Work, including Local / Offline. **Make Circuit Work** asks the selected model to design the circuit from the parts currently on the bench, then shows why that topology works, suggested swaps and adds, optional swaps for locked parts, safety callouts, and the jumper list. **Apply to Bench** places those helpers and wires, including CN403 5 V / E and the breadboard + / − rails. Parts you replaced yourself stay unchanged. Local / Offline still uses the built-in circuit guide. **Create WireViz** builds WireViz YAML from the live bench and shows the diagram in a drawer. If the local bridge can run `wireviz`, the drawer shows that SVG; otherwise it draws a local SVG preview. Copy or download the YAML and SVG, or **Regenerate** after wiring changes. **Create Fritzing** builds a Fritzing `.fz` sketch, a `.fzz` bundle, and a 2D breadboard preview from the same bench. Download the `.fzz` to open it in Fritzing. **Create LTspice** builds an LTspice `.asc` schematic and a SPICE `.cir` netlist from the live bench, then plots the 5 V rail, 3.3 V rail, and UART RX transient. If the local bridge can run `ngspice`, the drawer plots those samples; otherwise it plots an analytical preview. Download the `.asc` to open it in LTspice. With no vision key in `worker/.dev.vars`, photo identification stays local and says so.

## What you need

- Node.js 22.23.4 or newer
- Two terminal windows
- No Cloudflare, Neon, Stripe, or LLM account for the default mock coach

## 2–3 step macOS quickstart

```bash
git fetch origin cursor/guide-simulator-prototype-cc57
git checkout cursor/guide-simulator-prototype-cc57
npm ci
```

Terminal 1, the Astro site:

```bash
npm run dev
```

Terminal 2, the local Worker API and SQLite/D1:

```bash
cd worker
npm ci
npx wrangler dev --ip 127.0.0.1 --port 8787
```

Open http://localhost:4321/ and click **Start AI Guide** on a project card. That opens `/guide-prototype/?project=<slug>`. `/guide-prototype/` with no query defaults to ESPHome Midea XYE.

The guide first asks three card-aware intake questions. After you answer, ESPHome Midea XYE opens the bench simulator. Other cards open a guided plan with safety gates, coach, science, and quiz.

Wrangler creates a local D1/SQLite database automatically. The Worker also applies the schema on the first request. You start with 100 mock credits.

## Optional live LLM mode

The default coach is a context-aware mock. It needs zero API keys and still walks mistakes, three science depths, and Quiz Me.

To try a live model, copy the example file and add one provider:

```bash
cp worker/.dev.vars.example worker/.dev.vars
```

Then edit `worker/.dev.vars`:

```bash
OPENAI_API_KEY=sk-...
# or
ANTHROPIC_API_KEY=...
# Claude models such as claude-opus-5-5 use ANTHROPIC_API_KEY.
# If that key is missing, a Claude choice falls back to the local guide.
# Or, with the ant CLI already signed in (`ant auth login`) and no API key:
# ANTHROPIC_BRIDGE_URL=http://127.0.0.1:8788
# or
OLLAMA_BASE_URL=http://127.0.0.1:11434
# optional
LLM_MODEL=gpt-6.1-terra
```

Restart `wrangler dev` after changing `.dev.vars`. Safety gates stay in Worker code. The model cannot mark a gate complete.

For Claude through the local `ant` CLI, start the bridge in a third terminal before using a Claude model:

```bash
npm --prefix worker run ant-bridge
```

The bridge listens on `http://127.0.0.1:8788` and forwards Messages API requests to `ant messages create --format json`.

## How the prototype maps to the later stack

| Local now | Later hosted shape |
| --- | --- |
| Astro page on localhost:4321 | Static site / Cloudflare Pages |
| `wrangler dev` on localhost:8787 | Cloudflare Worker `guide.diystudio.ai` |
| Local D1 / SQLite | Neon Postgres credit ledger |
| Mock 100-credit ledger + top-up button | Stripe Checkout + webhooks |
| Mock coach or optional OpenAI / Anthropic / Ollama | AI Gateway + GPT-6.1 Terra / Claude Opus 5.5 |

## Try the safety gates

1. Click **Start AI Guide** on the ESPHome Midea XYE card, answer the three intake questions, then press **Done** on Pre-flight.
2. Press **Done** again on the safety briefing without ticking the boxes. The Worker returns a blocked gate. The coach cannot skip it.
3. Tick the two bench gates, then continue.
4. Place parts and wire the LED. Skip the resistor or reverse the LED to see immediate feedback.
5. After the bench is complete, open **Explain the Science** and **Quiz Me**.

GameState JSON events appear in the right-hand log as you place parts, land wires, and change USB power.
