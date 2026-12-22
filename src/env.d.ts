// Attributify for `.astro` files: any `u-*` attribute is allowed. Listing every
// name through UnoCSS's own `AttributifyNames` makes `astro check` take minutes.
declare namespace astroHTML.JSX {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- only an interface merges into Astro's own
  interface HTMLAttributes extends Partial<
    Record<`u-${string}`, string | boolean>
  > {}
}
