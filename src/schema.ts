import { z } from 'astro/zod'
import type { SchemaContext } from 'astro:content'

/** true draws a preview card for shared links, false has none, and a name is a
 * file in `public/og-images/`. */
const ogImage = z.union([z.string(), z.boolean()]).default(true)

export const pageSchema = z.object({
  title: z.string().default(''),
  subtitle: z.string().default(''),
  description: z.string().default(''),
  ogImage,
})

const text = z.string().transform((value) => value.trim())

export const postSchema = ({ image }: SchemaContext) =>
  z.object({
    /** Search engines cut longer titles off. */
    title: z
      .string()
      .max(60)
      .transform((value) => value.trim()),
    subtitle: text.default(''),
    description: text.default(''),
    tags: z.array(z.string()).default([]),
    cover: z.union([image(), z.url()]).default(''),
    coverAlt: z.string().default(''),
    /** Beside the post on Blog. Unlike `cover`, it isn't in the post itself. */
    photo: image().optional(),
    pubDate: z.coerce.date(),
    lastModDate: z.union([z.coerce.date(), z.literal('')]).optional(),
    /** true works it out, false hides it, and a number is taken as it is. */
    minutesRead: z.union([z.number(), z.boolean()]).default(true),
    ogImage,
    toc: z.boolean().default(true),
    share: z.boolean().default(true),
    /** Comments. */
    giscus: z.boolean().default(true),
    search: z.boolean().default(true),
    /** Sends readers on to another address. */
    redirect: z
      .union([z.url({ error: 'Invalid url.' }), z.literal('')])
      .default(''),
    /** The sky as it was over Kerala when this came out, not as it is now. Only for
     * a `pubDate` with a real time of day. */
    keepSky: z.boolean().default(false),
    /** Only in development. */
    draft: z.boolean().default(false),
    /** The series' name. By default, that of the folder it is in. */
    series: z.string().default(''),
    /** The place in a series, when it isn't the order they came out in. */
    order: z.number().optional(),
  })
