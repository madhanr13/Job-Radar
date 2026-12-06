import https from "node:https";
import { lookup } from "node:dns/promises";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import ipaddr from "ipaddr.js";

const limit = 256 * 1024,
  day = 86400000;
export function validPNG(buffer) {
  if (
    buffer.length < 33 ||
    buffer.length > limit ||
    buffer.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
    buffer.toString("ascii", 12, 16) !== "IHDR"
  )
    return false;
  const width = buffer.readUInt32BE(16),
    height = buffer.readUInt32BE(20);
  // Employer-supplied wordmarks can be wide, but limit total decoded pixels.
  return (
    width >= 16 &&
    height >= 16 &&
    width <= 2048 &&
    height <= 2048 &&
    width * height <= 1024 * 1024
  );
}
async function download(employer) {
  const url = new URL(employer.logo.url);
  if (
    url.protocol !== "https:" ||
    url.hostname !== (employer.logo.assetHost || employer.domain) ||
    url.port ||
    url.username ||
    url.password
  )
    throw Error("Unapproved logo");
  const addresses = (await lookup(url.hostname, { all: true })).filter(
    ({ address }) => ipaddr.process(address).range() === "unicast",
  );
  if (!addresses.length) throw Error("No approved public destination");
  const address = addresses.find((a) => a.family === 4) || addresses[0];
  // Pin the DNS result while keeping the original TLS server name; no redirects.
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        agent: false,
        family: address.family,
        lookup: (_host, opts, cb) =>
          opts.all
            ? cb(null, [address])
            : cb(null, address.address, address.family),
        signal: AbortSignal.timeout(8000),
      },
      (res) => {
        if (
          res.statusCode !== 200 ||
          !["image/png", "application/octet-stream"].includes(
            res.headers["content-type"]?.split(";")[0],
          ) ||
          Number(res.headers["content-length"]) > limit
        ) {
          res.destroy();
          return reject(Error("Unsupported image"));
        }
        let bytes = 0;
        const chunks = [];
        res.on("error", reject);
        res.on("data", (chunk) => {
          bytes += chunk.length;
          if (bytes > limit) res.destroy(Error("Image too large"));
          else chunks.push(chunk);
        });
        res.on("end", () => {
          const b = Buffer.concat(chunks);
          if (validPNG(b)) resolve(b);
          else reject(Error("Invalid PNG"));
        });
      },
    );
    req.on("error", reject);
  });
}
export function logoResolver(directory, fetchLogo = download) {
  const pending = new Map();
  return async function logo(employer) {
    if (!employer.logo?.url) return null;
    const key = employer.domain;
    if (pending.has(key)) return pending.get(key);
    const operation = (async () => {
      const file = new URL(`mark-${key}.json`, directory);
      const prior = await readFile(file, "utf8")
        .then(JSON.parse)
        .catch(() => null);
      if (prior?.url === employer.logo.url && prior.expires > Date.now())
        return prior.png ? Buffer.from(prior.png, "base64") : null;
      let png = null;
      try {
        png = await fetchLogo(employer);
      } catch {
        /* Initials remain visible. */
      }
      await mkdir(directory, { recursive: true });
      await writeFile(
        file,
        JSON.stringify({
          ...employer.logo,
          png: png?.toString("base64"),
          expires: Date.now() + day * (png ? 30 : 2),
        }),
      );
      return png;
    })();
    pending.set(key, operation);
    try {
      return await operation;
    } finally {
      pending.delete(key);
    }
  };
}
