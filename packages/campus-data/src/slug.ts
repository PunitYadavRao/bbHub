export function slugifyCampusName(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Generates a unique campus slug (`iit-delhi`), appending `-city` then `-country` then numeric suffix
 * if a collision occurs.
 */
export function resolveUniqueCampusSlug(
  name: string,
  city: string | null | undefined,
  countryCode: string,
  takenSlugs: Set<string>,
): string {
  const base = slugifyCampusName(name) || "campus";
  if (!takenSlugs.has(base)) return base;

  if (city) {
    const withCity = `${base}-${slugifyCampusName(city)}`.slice(0, 96);
    if (!takenSlugs.has(withCity)) return withCity;
  }

  const withCountry = `${base}-${countryCode.toLowerCase()}`.slice(0, 96);
  if (!takenSlugs.has(withCountry)) return withCountry;

  let n = 2;
  while (takenSlugs.has(`${withCountry}-${n}`)) n += 1;
  return `${withCountry}-${n}`;
}
