import { cookies } from "next/headers";
import { backendFetch, hasBackendConnection } from "../../lib/api.server";

export async function getAdminStaffSession() {
  if (!(await hasBackendConnection())) {
    return null;
  }
  const cookieHeader = (await cookies()).toString();
  try {
    const res = await backendFetch("/admin/me", {
      method: "GET",
      cache: "no-store",
      headers: cookieHeader ? { cookie: cookieHeader } : {},
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.data ?? null;
  } catch {
    return null;
  }
}
