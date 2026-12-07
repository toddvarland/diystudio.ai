import { getCollection, type CollectionEntry } from "astro:content";

export type Project = CollectionEntry<"projects">;

function byOrder(a: Project, b: Project): number {
  const ao = a.data.order ?? Number.MAX_SAFE_INTEGER;
  const bo = b.data.order ?? Number.MAX_SAFE_INTEGER;
  if (ao !== bo) return ao - bo;
  return a.data.title.localeCompare(b.data.title);
}

function byAdded(a: Project, b: Project): number {
  const ad = a.data.added;
  const bd = b.data.added;
  if (ad && bd && ad !== bd) return ad < bd ? 1 : -1;
  if (ad && !bd) return -1;
  if (!ad && bd) return 1;
  return a.data.title.localeCompare(b.data.title);
}

export async function loadProjects(): Promise<{
  examples: Project[];
  community: Project[];
  grid: Project[];
}> {
  const all = await getCollection("projects");
  const examples = all.filter((project) => project.data.kind === "example").sort(byOrder);
  const community = all.filter((project) => project.data.kind === "project").sort(byAdded);
  return { examples, community, grid: [...community, ...examples] };
}

export function hostFromUrl(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}
