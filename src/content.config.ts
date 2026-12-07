import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const httpUrl = z.string().refine((value) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}, "Use an http or https URL");

const projects = defineCollection({
  loader: glob({
    base: "./src/content/projects",
    pattern: "**/*.md",
  }),
  schema: z
    .object({
      title: z.string().min(1),
      url: httpUrl.optional(),
      summary: z.string().min(1).max(120),
      maker: z.string().min(1).optional(),
      thumbnail: z
        .string()
        .refine(
          (value) => value.startsWith("/") && !value.includes("..") && !value.includes("//"),
          "Use a site path such as /projects/photo.jpg",
        )
        .optional(),
      tags: z.array(z.string().min(1)).default([]),
      goal: z.enum(["control", "extend-life", "add-capability"]),
      tools: z.array(z.string().min(1)).default([]),
      added: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
        .optional(),
      kind: z.enum(["example", "project"]),
      order: z.number().int().positive().optional(),
      links: z
        .array(
          z.object({
            label: z.string().min(1),
            href: httpUrl,
          }),
        )
        .default([]),
    })
    .refine((data) => data.kind === "example" || Boolean(data.url), {
      message: "A project needs a url",
      path: ["url"],
    })
    .refine((data) => data.kind === "example" || Boolean(data.maker), {
      message: "A project needs a maker",
      path: ["maker"],
    }),
});

const tooling = defineCollection({
  loader: glob({
    base: "./src/content/tooling",
    pattern: "**/*.md",
  }),
  schema: z.object({
    title: z.string().min(1),
    url: httpUrl,
    summary: z.string().min(1).max(120),
    maker: z.string().min(1).optional(),
    tags: z.array(z.string().min(1)).default([]),
    added: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
      .optional(),
  }),
});

export const collections = { projects, tooling };
