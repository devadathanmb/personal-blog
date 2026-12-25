export interface TagRelations {
  /** Every tag once, in alphabetical order. */
  unique: string[]
  /** For each tag, the others it appears with. */
  relations: Record<string, string[]>
}

/** Works out which tags appear together, from the tags of each post. */
export function buildTagRelations(tagsByPost: string[][]): TagRelations {
  const related = new Map<string, Set<string>>()

  for (const postTags of tagsByPost) {
    const tags = new Set(postTags.map((tag) => tag.trim()).filter(Boolean))
    for (const tag of tags) {
      const others = related.get(tag) ?? new Set()
      for (const other of tags) if (other !== tag) others.add(other)
      related.set(tag, others)
    }
  }

  const unique = [...related.keys()].sort((a, b) => a.localeCompare(b))
  return {
    unique,
    relations: Object.fromEntries(
      unique.map((tag) => [tag, [...(related.get(tag) ?? [])]])
    ),
  }
}
