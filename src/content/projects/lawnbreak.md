---
title: Lawnbreak
url: https://blog.nickpage.tech/post/2026-12-06-replaced-my-sprinkler-controllers-cloud-dongle-with-claude
summary: Replaced a Rain Bird sprinkler's cloud-tied Wi-Fi module with local-first hardware, firmware and app.
maker: Nicholas Page
tags:
  - irrigation
  - home automation
  - ESP32/ESPHome
  - PCB
  - right-to-repair
  - local-first
  - Home Assistant
goal: control
kind: project
tools:
  - Claude
added: "2026-12-07"
links:
  - label: Website
    href: https://lawnbreak.com
  - label: Code
    href: https://github.com/AndBobsYourUncle/lawnbreak
---

The write-up is titled "I Replaced My Sprinkler's Cloud Dongle, With Claude" and was published on December 6, 2026.

In three weeks of working with Claude, Nicholas Page built a plug-in replacement for the Rain Bird LNK2 Wi-Fi module on an ESP-Me3 controller. That included a Raspberry Pi tap HAT so Claude could sniff the handshake over SSH, custom PCBs from JLCPCB, open firmware, Home Assistant/local control, and an iPhone app. It was his first soldering project. The work also extends the life of the controller. It builds on the MIT-licensed work of sjwright (rainbird-esphome) and adidooo.
