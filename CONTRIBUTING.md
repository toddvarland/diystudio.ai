# Contributing to DIY Studio

DIY Studio publishes projects by people who use AI coding and analysis tools on things they own: to control them, keep them working, or add something they could not do before.

The home page is a grid of cards. Each card is one project. The card links to that project’s own page. The page can be anywhere: a Git repository, a personal site, Hackaday, YouTube, a forum post, or something else.

A card is a Markdown file in `src/content/projects/`. The site is static. It rebuilds when a pull request merges to `main`.

## Add a project

Use either path.

### GitHub issue

Open a [Submit a project](https://github.com/toddvarland/diystudio.ai/issues/new?template=submit-project.yml) issue. Include:

- a title
- the URL of the project’s own page
- a one-sentence summary that fits on a small card
- the maker’s name or handle
- tags, such as home automation, vehicle, appliance, or electronics
- the goal: Control, Extend life, or Add capability
- the AI tools used
- an image, if you have one you want copied into the site
- a date, if you want one other than the day the card is added

A maintainer turns that into a file in `src/content/projects/`.

### Pull request

1. Fork the repository, or branch from `main` if you can push.
2. Add `src/content/projects/your-project.md`. Use lowercase words separated by hyphens. That name is only the file id. People open the `url` in the file, not a page on this site.
3. Open a pull request. The build checks the fields. A file that does not match does not merge cleanly.

If the project has no public URL, do not invent one. A card without `url` is shown as a non-clickable example. Submissions use `kind: project` and include a real `url`.

## Fields

| Field | Required | What to put |
| --- | --- | --- |
| `title` | Yes | A short name. It is the card heading. |
| `url` | Yes for a project | http or https page where the project lives. The whole card links here, in the same tab. |
| `links` | No | Other pages, each with a `label` and an http or https `href`. Stored with the project. They are not the card link. |
| `summary` | Yes | One short sentence. 120 characters at most, so it fits the card. |
| `maker` | Yes for a project | Name or handle. Stored with the project. Examples can omit it. |
| `tags` | No | Categories. For example: home automation, vehicle, appliance, electronics. |
| `goal` | Yes | `control`, `extend-life`, or `add-capability`. Shown as a badge on the card. |
| `tools` | No | AI tools used, as a list. |
| `added` | No | `YYYY-MM-DD`, in quotes so it stays a string. Newer dates are listed first among contributed projects. |
| `thumbnail` | No | A file in this repository, such as `/projects/photo.jpg` (the file lives at `public/projects/photo.jpg`). If you omit it, the card shows a letter. The site does not load images from other servers. |
| `kind` | Yes | `project` for a submission. `example` is reserved for the illustrative cards. Those stay marked Example. |
| `order` | No | A positive integer. Lower numbers sort first. The built-in examples use it. |

The card itself shows the title, the summary, the goal, and the host name from `url`. Maker, tags, tools, date, thumbnail, and `links` stay in the file. A thumbnail, when present, is the small image on the card. `links` are not the address the card opens.

## A file you can start from

```markdown
---
title: Short project name
url: https://example.com/replace-me
summary: One short sentence that fits on the card.
maker: Name or handle
tags:
  - home automation
goal: control
kind: project
tools:
  - Claude
added: "2026-12-07"
thumbnail: /projects/your-image.jpg
---

Notes for maintainers, if you need them. This text is not shown on the card.
The card links to url. example.com above is a placeholder, not a real link.
Delete thumbnail if you have no image in this repository.
```

`example.com` is a placeholder. Replace it with the real project page, or the card cannot be a submission.

## What to leave out

- Private data, account details, precise locations, and anything the author does not want public.
- A URL you do not want people to open. If there is no public page, do not invent one.
- Counts, testimonials, or claims the project cannot stand behind.
- Images hotlinked from somewhere else. Put the image in `public/projects/` and point `thumbnail` at it.

A file with `kind: example` is an illustration. It has no `url`, so its card is not a link.

## Add a tool

Tooling is a second page, at `/tooling/`. It uses the same kind of card as projects, once there is something to list. There are no entries yet.

Add `src/content/tooling/your-tool.md`:

| Field | Required | What to put |
| --- | --- | --- |
| `title` | Yes | A short name. It is the card heading. |
| `url` | Yes | The tool’s own page. The card links here. |
| `summary` | Yes | One short sentence. 120 characters at most. |
| `maker` | No | Name or handle. |
| `tags` | No | A list of categories. |
| `added` | No | `YYYY-MM-DD`, in quotes. |

Do not invent a tool, a link, or a count. If there is no public page, leave the file out.

## Run the site locally

Requirements: Node.js 22.23.4 or newer.

```bash
npm ci
npm run dev
```

Open `http://localhost:4321`. `npm run build` writes the static site to `dist/`.
