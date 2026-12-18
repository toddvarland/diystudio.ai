export type CommunitySite = {
  name: string;
  url: string;
  description: string;
  tags: readonly string[];
};

export type CommunityCategory = {
  id: string;
  title: string;
  nav: string;
  sites: readonly CommunitySite[];
};

/**
 * Sites where people who build hardware with AI gather.
 * Descriptions omit the trailing "Serves …" line from the source list.
 * Entries in that list’s “Left Out” section are not included.
 */
export const communityCategories: readonly CommunityCategory[] = [
  {
    id: "communities",
    title: "Dedicated Vibe-Hardware Communities & Hubs",
    nav: "Communities & hubs",
    sites: [
      {
        name: "Vibe Hardware Club",
        url: "https://www.skool.com/vibehardwareclub",
        description:
          "A free Skool community (about 600 members) run by Nick Fisher for building real devices on cheap boards with AI-written code, with shared builds, parts lists, prompts, and a classroom.",
        tags: ["vibe hardware", "vibe coding hardware"],
      },
      {
        name: "Afterware",
        url: "https://afterware.xyz/",
        description:
          "A gallery of hardware people are building with AI and off-the-shelf parts, with parts, code, difficulty, cost, and an AI-buildability score, plus beginner’s guides.",
        tags: ["vibe hardware", "vibe coding hardware"],
      },
      {
        name: "Afterware: Vibe-coded hardware",
        url: "https://afterware.xyz/vibe-coded",
        description: "Afterware’s collection of projects whose makers used AI tools to write the code.",
        tags: ["vibing hardware"],
      },
      {
        name: "Schematik Community",
        url: "https://www.schematik.io/community",
        description:
          "Community ESP32, Arduino, and Pico builds made with Schematik’s AI hardware builder, each with wiring diagram, parts list, and code, ready to remix.",
        tags: ["vibe coding hardware", "Cursor for hardware"],
      },
      {
        name: "ProtoGoat",
        url: "https://proto-goat.com/",
        description:
          "An early-access community where hardware makers share and remix builds with “AI as the co-engineer,” with a build feed, groups, and an AI Forge.",
        tags: ["vibe hardware", "vibe coding hardware"],
      },
      {
        name: "SpeedUp",
        url: "https://speed-up.ai/",
        description:
          "An AI tool to design hardware prototypes (enclosures, schematics, PCB, BOM, KiCad files) and share or fork community builds.",
        tags: ["prompt to hardware", "agentic hardware design"],
      },
      {
        name: "HardwareLab",
        url: "https://hardwarelab.dev/",
        description:
          "A directory of AI hardware projects you can build at home (ESP32, Raspberry Pi), each linked to the maker who built it.",
        tags: ["vibe coding hardware"],
      },
      {
        name: "Vibe Manufacturing notes",
        url: "https://aivibemanufacturing.com/",
        description:
          "Guides and field notes on describing a part, having AI draft the CAD or PCB, and sending the file to a laser, CNC, PCB, or print shop.",
        tags: ["vibe manufacturing"],
      },
      {
        name: "r/ArdunioVibeBuilding",
        url: "https://www.reddit.com/r/ArdunioVibeBuilding/",
        description:
          "A small Reddit community for vibe coding Arduino projects (spelled “Ardunio” in the subreddit name).",
        tags: ["vibe coding hardware"],
      },
      {
        name: "r/vibecoding",
        url: "https://www.reddit.com/r/vibecoding/",
        description:
          "A general vibe-coding subreddit that hosts recurring threads on vibecoding physical electronic devices, PCBs, and enclosures.",
        tags: ["vibe coding hardware"],
      },
    ],
  },
  {
    id: "circuits",
    title: "AI-Native Hardware, Circuit & PCB Platforms",
    nav: "Circuits & PCBs",
    sites: [
      {
        name: "Vibe Hardware (vibehardware.ai)",
        url: "https://vibehardware.ai/",
        description:
          "Describe a gadget in plain words and get a board you can order, firmware to flash, and a case to print.",
        tags: ["vibe hardware"],
      },
      {
        name: "autonomous-vibe on GitHub",
        url: "https://github.com/autonomous-ai/autonomous-vibe",
        description:
          "Open-source project behind “Let’s vibe hardware: create magical things by chatting with AI.”",
        tags: ["vibe hardware"],
      },
      {
        name: "Anoda",
        url: "https://anoda.sh/",
        description:
          "“Vibe hardware. Describe it. Get a real board.” It lets AI tools compose a PCB from verified hardware blocks.",
        tags: ["vibe hardware", "vibe circuiting"],
      },
      {
        name: "VibeBB (Vibe BreadBoarding)",
        url: "https://vibebb.org/",
        description:
          "Describe what you want to build in natural language, and AI designs the circuit board, enclosure, and firmware, checked by deterministic gates and real-hardware evidence.",
        tags: ["Vibe BreadBoarding", "agentic hardware design"],
      },
      {
        name: "Schematik",
        url: "https://www.schematik.io/",
        description:
          "AI hardware builder for ESP32, Arduino, and Pico that turns a description into code, wiring diagrams, and step-by-step instructions.",
        tags: ["vibe coding hardware"],
      },
      {
        name: "IterxAI: Vibe Hardware & Vibe Maker",
        url: "https://www.iterx.ai/en/solutions/vibe-hardware",
        description:
          "Guide to IterxAI’s vibe hardware workflow: module selection, AI wiring diagrams, firmware, simulation, and carrier boards.",
        tags: ["vibe hardware", "Vibe Maker"],
      },
      {
        name: "Flux Community Projects",
        url: "https://www.flux.ai/p/projects",
        description:
          "Featured projects, templates, and resources from Flux, a browser-based AI circuit and PCB design tool.",
        tags: ["vibe circuiting", "prompt-to-PCB"],
      },
      {
        name: "tscircuit Community Index",
        url: "https://community.tscircuit.com/",
        description:
          "Searchable answers, experiments, and discoveries from the tscircuit Discord, an open-source code-based circuit design tool used with AI.",
        tags: ["vibe circuiting"],
      },
      {
        name: "Cherry Blossom",
        url: "https://www.trycherryblossom.com/",
        description:
          "AI PCB design software where an AI agent draws the schematic and routes the board from a prompt, with KiCad export.",
        tags: ["prompt-to-PCB"],
      },
      {
        name: "Nihil: Agentic hardware design",
        url: "https://nihil.sh/agentic-hardware-design/",
        description:
          "Explains agentic hardware design where AI agents plan, build, and test the PCB, firmware, and enclosure, and automated gates judge the result.",
        tags: ["agentic hardware design"],
      },
      {
        name: "ce-net: Prompt to hardware",
        url: "https://ce-net.com/vibe/",
        description:
          "Describe a product in plain words and get a CAD design, manufacturing simulation, and a price.",
        tags: ["prompt to hardware"],
      },
    ],
  },
  {
    id: "cad",
    title: "AI-Native 3D / Text-to-CAD / Vibe Manufacturing Sites",
    nav: "CAD & manufacturing",
    sites: [
      {
        name: "text-to-cad",
        url: "https://www.texttocad.dev/",
        description:
          "Free, open-source CAD for AI agents like Codex and Claude Code that generates STEP, STL, and 3MF models.",
        tags: ["text-to-CAD"],
      },
      {
        name: "text-to-cad on GitHub",
        url: "https://github.com/earthtojake/text-to-cad",
        description: "Source repository and discussions for the open-source text-to-cad project.",
        tags: ["text-to-CAD"],
      },
      {
        name: "Zoo Community Forum",
        url: "https://community.zoo.dev/",
        description: "Community forum for Zoo’s AI-driven CAD tools and API, with a text-to-CAD tag.",
        tags: ["text-to-CAD", "vibe CAD"],
      },
      {
        name: "CortexCAD Gallery",
        url: "https://cortexcad.com/gallery",
        description: "Gallery of AI CAD designs, turning text prompts into 3D engineering parts.",
        tags: ["text-to-CAD", "vibe CAD"],
      },
      {
        name: "ForgeCAD Gallery",
        url: "https://forgecad.io/gallery",
        description: "Community parametric CAD models published by ForgeCAD users, with source you can copy.",
        tags: ["vibe CAD"],
      },
      {
        name: "TellCAD Gallery",
        url: "https://tellcad.com/gallery",
        description: "Models made with TellCAD, each showing the prompt that built it.",
        tags: ["text-to-CAD"],
      },
      {
        name: "TextoCAD Gallery",
        url: "https://textocad.com/gallery",
        description: "Real CAD models generated from text prompts, with the prompt and downloadable files.",
        tags: ["text-to-CAD"],
      },
      {
        name: "Ragnar Gallery",
        url: "https://app.ragnar.build/gallery",
        description:
          "Public CAD models shared by the Ragnar community for 3D printing, prototyping, and robotics.",
        tags: ["vibe manufacturing"],
      },
      {
        name: "AI Hardware Design",
        url: "https://aihardwaredesign.com/",
        description:
          "AI tool that turns a sentence, photo, or sketch into an editable 3D CAD part, plus blog comparisons of AI PCB tools.",
        tags: ["text-to-CAD", "vibe manufacturing"],
      },
    ],
  },
  {
    id: "writing",
    title: "Blogs, Creators & Newsletters Covering the Space",
    nav: "Blogs & newsletters",
    sites: [
      {
        name: "atomic14: Vibing a PCB",
        url: "https://www.atomic14.com/2025/07/12/vibing-hardware",
        description: "Maker blog and video by atomic14 on letting AI design an ESP32-S3 board from scratch.",
        tags: ["vibing hardware"],
      },
      {
        name: "Ben Gillett: vibe hacking",
        url: "https://blog.bengillett.com/03-12-26-vibe-hacking",
        description: "Maker blog post using the term “vibe hacking” for building hardware with AI.",
        tags: ["vibe hacking"],
      },
      {
        name: "xavijam: Vibe-soldering a thermostat",
        url: "https://xavijam.com/posts/vibe-soldering-a-thermostat",
        description: "Build log of making a thermostat with AI, a soldering iron, and a 3D printer.",
        tags: ["vibe soldering"],
      },
      {
        name: "HardwareLab newsletter",
        url: "https://hardwarelab.dev/newsletter/",
        description: "Weekly email with five AI + hardware builds every Thursday.",
        tags: ["vibe coding hardware"],
      },
      {
        name: "Hardware FYI",
        url: "https://hardwarefyi.substack.com/",
        description:
          "Newsletter with deep dives, news, and stories on hardware and the companies building it, including AI in hardware.",
        tags: ["agentic hardware design"],
      },
      {
        name: "Opus Labs: Hardware Needs Its Vibe Coding Moment",
        url: "https://opuslabs.substack.com/p/hardware-needs-its-vibe-coding-moment",
        description: "Essay on bringing vibe coding to hardware builders.",
        tags: ["vibe coding hardware"],
      },
      {
        name: "Embedded Rustacean",
        url: "https://blog.theembeddedrustacean.com/",
        description: "Embedded development blog that covered Espressif’s ESP-Mosaico and its ChatCoding feature.",
        tags: ["ChatCoding"],
      },
    ],
  },
  {
    id: "makers",
    title: "Established Maker Communities Where This Crowd Gathers",
    nav: "Maker communities",
    sites: [
      {
        name: "Hackaday: Vibe Coding tag",
        url: "https://hackaday.com/tag/vibe-coding/",
        description: "Hackaday posts tagged vibe coding, including hardware mods and builds made with AI.",
        tags: ["vibe coding hardware"],
      },
      {
        name: "Hackaday.io",
        url: "https://hackaday.io/",
        description: "Project-sharing site where makers post builds, including projects whose code Claude wrote.",
        tags: ["vibe coding hardware"],
      },
      {
        name: "Hackster.io",
        url: "https://www.hackster.io/",
        description: "Hardware project showcase and news site; hosts projects made by “vibe circuiting.”",
        tags: ["vibe circuiting"],
      },
      {
        name: "r/esp32",
        url: "https://www.reddit.com/r/esp32/",
        description:
          "Large ESP32 subreddit with frequent “I vibe coded my first project” and AI-built ESP32 posts.",
        tags: ["vibe coding hardware", "vibing hardware"],
      },
      {
        name: "r/arduino",
        url: "https://www.reddit.com/r/arduino/",
        description: "Arduino subreddit with threads on vibe coding for Arduino.",
        tags: ["vibe coding hardware"],
      },
      {
        name: "r/electronics",
        url: "https://www.reddit.com/r/electronics/",
        description: "General electronics subreddit where AI-assisted circuit and hardware questions come up.",
        tags: ["vibe circuiting"],
      },
      {
        name: "r/PrintedCircuitBoard",
        url: "https://www.reddit.com/r/PrintedCircuitBoard/",
        description: "PCB design and review subreddit, a natural stop for AI-designed boards.",
        tags: ["prompt-to-PCB"],
      },
      {
        name: "KiCad.info Forums",
        url: "https://forum.kicad.info/",
        description:
          "KiCad’s user forum, with threads on vibe coding a PCB and vibe-circuiting tools that export KiCad files.",
        tags: ["vibe circuiting"],
      },
      {
        name: "Arduino Forum",
        url: "https://forum.arduino.cc/",
        description:
          "Official Arduino forum with threads on using Claude Code and other AI to program ESP32 and Arduino projects.",
        tags: ["vibe coding hardware"],
      },
      {
        name: "Adafruit Learning System",
        url: "https://learn.adafruit.com/",
        description: "Adafruit’s tutorial library, including guides on writing project code with ChatGPT.",
        tags: ["vibe coding hardware"],
      },
      {
        name: "Adafruit Playground",
        url: "https://adafruit-playground.com/",
        description: "User-written Adafruit project notes, including AI-assisted CircuitPython builds.",
        tags: ["vibe coding hardware"],
      },
      {
        name: "Instructables",
        url: "https://www.instructables.com/",
        description: "Long-running DIY tutorial community where AI-assisted electronics builds are shared.",
        tags: ["vibe coding hardware"],
      },
      {
        name: "Printables",
        url: "https://www.printables.com/",
        description: "3D-printing model community where AI-designed parts and enclosures end up.",
        tags: ["vibe manufacturing", "text-to-CAD"],
      },
      {
        name: "r/3Dprinting",
        url: "https://www.reddit.com/r/3Dprinting/",
        description:
          "Large 3D-printing subreddit where AI-generated models and printing questions are discussed.",
        tags: ["vibe manufacturing"],
      },
      {
        name: "Hacker News",
        url: "https://news.ycombinator.com/",
        description: "Tech discussion site with threads on vibe-coding a PCB and vibe circuit-building.",
        tags: ["vibe circuiting"],
      },
      {
        name: "Raspberry Pi Forums",
        url: "https://forums.raspberrypi.com/",
        description:
          "Official Raspberry Pi community forums, relevant because many AI hardware builds use Pi boards.",
        tags: ["vibe coding hardware"],
      },
    ],
  },
  {
    id: "repair",
    title: "Owned-Product Repair, Local Control & Hardware Hacking",
    nav: "Repair & local control",
    sites: [
      {
        name: "r/Esphome",
        url: "https://www.reddit.com/r/Esphome/",
        description:
          "Local control of appliances, HVAC, mini-splits, garage doors, and smart gear with ESPHome.",
        tags: ["local control", "ESPHome"],
      },
      {
        name: "r/homeassistant",
        url: "https://www.reddit.com/r/homeassistant/",
        description:
          "Large community retrofitting cloud-locked and “dumb” home hardware into local-only control.",
        tags: ["local control", "home automation"],
      },
      {
        name: "r/HardwareHacking",
        url: "https://www.reddit.com/r/HardwareHacking/",
        description:
          "Hardware teardowns, UART/RS-485/JTAG reverse-engineering, and flashing custom firmware onto consumer devices.",
        tags: ["hardware hacking", "reverse engineering"],
      },
      {
        name: "r/functionalprint",
        url: "https://www.reddit.com/r/functionalprint/",
        description:
          "3D-printed replacement parts, brackets, enclosures, and repair adapters for products people already own.",
        tags: ["3D printing", "repair parts"],
      },
      {
        name: "r/appliancerepair",
        url: "https://www.reddit.com/r/appliancerepair/",
        description:
          "Brand- and model-specific appliance troubleshooting, schematics, and repair guides.",
        tags: ["appliance repair"],
      },
      {
        name: "r/MechanicAdvice",
        url: "https://www.reddit.com/r/MechanicAdvice/",
        description: "Vehicle diagnostics and hands-on repair help indexed by make and model.",
        tags: ["vehicle repair"],
      },
      {
        name: "r/CarHacking",
        url: "https://www.reddit.com/r/CarHacking/",
        description: "CAN-bus, OBD-II, and automotive electronics reverse-engineering and mods.",
        tags: ["car hacking", "automotive electronics"],
      },
      {
        name: "r/righttorepair",
        url: "https://www.reddit.com/r/righttorepair/",
        description: "Owner-control, repairability, and keeping hardware out of landfills.",
        tags: ["right to repair"],
      },
      {
        name: "r/AskElectronics",
        url: "https://www.reddit.com/r/AskElectronics/",
        description:
          "Practical circuit troubleshooting and learning the electronics behind hardware builds and repairs.",
        tags: ["electronics"],
      },
      {
        name: "r/raspberry_pi",
        url: "https://www.reddit.com/r/raspberry_pi/",
        description: "Raspberry Pi hardware builds, retrofits, and home automation projects.",
        tags: ["Raspberry Pi", "home automation"],
      },
      {
        name: "r/selfhosted",
        url: "https://www.reddit.com/r/selfhosted/",
        description: "Local-first, subscription-free self-hosted software and hardware setups.",
        tags: ["self-hosted", "local-first"],
      },
    ],
  },
];

const expectedCounts = [10, 11, 9, 7, 16, 11];

const listedUrls = communityCategories.flatMap((category) => category.sites.map((site) => site.url));

if (
  communityCategories.length !== expectedCounts.length ||
  communityCategories.some((category, index) => category.sites.length !== expectedCounts[index]) ||
  new Set(listedUrls).size !== listedUrls.length
) {
  throw new Error("Community list no longer matches the six published groups (64 sites).");
}

export const communitySiteCount = listedUrls.length;
