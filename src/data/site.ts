export const site = {
  name: "DIY Studio",
  url: "https://diystudio.ai",
  description:
    "Projects people built with AI tools, to control, repair, and extend the things they own.",
  repo: "https://github.com/toddvarland/diystudio.ai",
  issue:
    "https://github.com/toddvarland/diystudio.ai/issues/new?template=submit-project.yml",
} as const;

export const goals = [
  {
    id: "control",
    number: "01",
    title: "Control",
    text: "Run it yourself. Local control and home automation, on hardware you can reach, without handing the device to a cloud service.",
  },
  {
    id: "extend-life",
    number: "02",
    title: "Extend life",
    text: "Keep it working. Diagnose a fault, replace what failed, and put older gear back into use. Right to repair, on something you already have.",
  },
  {
    id: "add-capability",
    number: "03",
    title: "Add capability",
    text: "Teach it a new trick. Add a sensor, a control, or a behavior the product never included.",
  },
] as const;

export const goalLabel = {
  control: "Control",
  "extend-life": "Extend life",
  "add-capability": "Add capability",
} as const;
