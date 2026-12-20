# DIY Studio

DIY Studio is a public site at [diystudio.ai](https://diystudio.ai) for makers who use AI coding and analysis tools to build things. It is a place to find a project, contribute to one, join the people building it, or leave with an idea.

The focus is owners of things they want to control, keep working, or add abilities to: right to repair, local control and home automation, reviving older gear, and adding features.

The site is a static [Astro](https://astro.build) project. The home page is the Projects tab: a grid of square project cards. Each card links to that project’s own page, which can live anywhere. Project entries are Markdown files in `src/content/projects/`. Tooling is a separate page at `/tooling/`. It is empty until Markdown files are added under `src/content/tooling/`. Community is a separate page at `/community/`, listing sites where people who build hardware with AI gather.

## Run it locally

Requirements: Node.js 22.23.4 or newer.

```bash
npm ci
npm run dev
```

Open http://localhost:4321.

A local-first AI Guide and dry-run simulator prototype is documented in [LOCAL_PROTOTYPE.md](LOCAL_PROTOTYPE.md). After the Worker is running, open http://localhost:4321/guide-prototype/.

```bash
npm run check
npm run build
npm run preview
```

`npm run build` writes the site to `dist/`.

## Add a project

Two ways:

1. Open a [Submit a project](https://github.com/toddvarland/diystudio.ai/issues/new?template=submit-project.yml) issue. A maintainer turns it into a card.
2. Open a pull request that adds `src/content/projects/your-project.md`.

The file needs a title, a `url` for the project’s own page, a one-line summary, a maker, a goal (`control`, `extend-life`, or `add-capability`), and can include tags, AI tools, a date, and a thumbnail stored in this repo. The card shows the title, summary, goal, and host name. The rest stays in the file.

The field list and what to leave out are in [CONTRIBUTING.md](CONTRIBUTING.md). The same notes are on the site at `/contribute/`. The longer explanation of the site is at `/about/`.

`kind: example` is for the illustrative cards already in the repo. They have no `url`, so they are not links. A submission uses `kind: project` and a real URL. The build rejects a file that does not match the schema.

## Deploy

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) builds the site and deploys it to GitHub Pages on every push to `main`. Pull requests run [`.github/workflows/ci.yml`](.github/workflows/ci.yml), which typechecks and builds without deploying.

In the repository settings, **Pages → Build and deployment → Source** must be **GitHub Actions**. The custom domain is the apex only: `diystudio.ai`.

`public/CNAME` contains that domain so the built site records it. With an Actions publishing source, GitHub uses the custom domain saved in the Pages settings. Set that to `diystudio.ai`, with no `www` name. Enforce HTTPS after GitHub has issued the certificate.

The workflow has to be on the default branch before the first deploy.

## DNS

The site is the apex domain `diystudio.ai`. These records are already live:

| Type | Host | Value |
| --- | --- | --- |
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| AAAA | `@` | `2606:50c0:8000::153` |
| AAAA | `@` | `2606:50c0:8001::153` |
| AAAA | `@` | `2606:50c0:8002::153` |
| AAAA | `@` | `2606:50c0:8003::153` |

GitHub's notes on [managing a custom domain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) and [verifying a domain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages) cover the Pages setting and the certificate. Verifying the domain stops another repository from claiming it.
