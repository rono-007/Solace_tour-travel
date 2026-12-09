import "server-only";

export async function apiRequest(path, options = {}) {
  if (!process.env.API_BASE_URL)
    throw new Error("The enquiry service is not connected yet.");
  const response = await fetch(
    new URL("/api/v1" + path, process.env.API_BASE_URL),
    {
      ...options,
      signal: AbortSignal.timeout(8000),
    },
  );
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(
      body.error?.message || "The service is temporarily unavailable.",
    );
    error.status = response.status;
    error.fields = body.error?.fields;
    throw error;
  }
  return body.data;
}
