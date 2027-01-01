import { pathToFileURL } from "node:url";
export async function check(address, get = fetch) {
  const url = new URL(address);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw Error("Expected HTTPS origin");
  const response = await get(new URL("/api/health", url), {
    signal: AbortSignal.timeout(9000),
    redirect: "error",
    cache: "no-store",
  });
  if (response.status !== 200) throw Error("Health endpoint unavailable");
  const body = await response.json();
  if (body?.ok !== true || body?.service !== "pixelgenix-api")
    throw Error("Unexpected health response");
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    await check(process.env.PG_HEALTH_ORIGIN);
    console.log("PixelGenix API reachable");
  } catch {
    console.error(
      "API health check failed. Check PG_HEALTH_ORIGIN, TLS and API availability.",
    );
    process.exitCode = 1;
  }
}
