export function pageMetadata(title, description, path) {
  return {
    title: title + " | Solace",
    description,
    alternates: { canonical: path },
  };
}
export function tripQuery(params) {
  const query = new URLSearchParams();
  if (
    typeof params.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.date)
  )
    query.set("date", params.date);
  if (
    /^\d+$/.test(params.travellers) &&
    Number(params.travellers) >= 1 &&
    Number(params.travellers) <= 50
  )
    query.set("travellers", params.travellers);
  return query.size ? "?" + query.toString() : "";
}
