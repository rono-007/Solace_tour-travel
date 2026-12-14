export function pageMetadata(title, description, path) {
  return {
    title: title + " | Solace",
    description,
    alternates: { canonical: path },
  };
}
export function tripQuery(params) {
  const query = new URLSearchParams();
  for (const key of ["date", "to"]) {
    const value = params[key];
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) query.set(key, value);
  }
  for (const [key, min, max] of [["travellers", 1, 50], ["children", 0, 50], ["infants", 0, 20]]) {
    const value = params[key];
    if (typeof value === "string" && /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max) query.set(key, value);
  }
  return query.size ? "?" + query : "";
}
