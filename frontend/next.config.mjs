const mediaOrigin = process.env.MEDIA_ORIGIN;
const remotePatterns = [];
if (mediaOrigin) {
  const url = new URL(mediaOrigin);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error("MEDIA_ORIGIN must be an HTTPS asset prefix.");
  remotePatterns.push({
    protocol: "https",
    hostname: url.hostname,
    port: url.port,
    pathname: url.pathname.replace(/\/$/, "") + "/**",
  });
}
export default {
  images: {
    localPatterns: [
      { pathname: "/assets/**", search: "" },
      { pathname: "/api/v1/media/**", search: "" },
    ],
    remotePatterns,
  },
  env: { NEXT_PUBLIC_MEDIA_ORIGIN: mediaOrigin || "" },
};
