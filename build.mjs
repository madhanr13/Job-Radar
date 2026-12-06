import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
// Keep the previous private deployment target intact. Only dist/catalog is
// suitable for a global preview; it has no curator code or private assets.
async function build(source, output, modules) {
  await mkdir(output, { recursive: true });
  for (const name of modules)
    await copyFile(`${source}/${name}.mjs`, `${output}/${name}.mjs`);
  const assets = {};
  for (const [path, file] of Object.entries({
    "/": "index.html",
    "/app.js": "app.js",
    "/style.css": "style.css",
  })) {
    assets[path] = await readFile(
      `${file === "style.css" ? "src" : source}/${file}`,
      "utf8",
    );
  }
  await writeFile(
    `${output}/assets.mjs`,
    "export default " + JSON.stringify(assets) + ";\n",
  );
  await copyFile(`${source}/worker.mjs`, `${output}/index.js`);
}
await build("src/private", "dist/server", ["feed", "matching", "curated"]);
await build("src", "dist/catalog", [
  "registry",
  "locations",
  "providers",
  "catalog",
  "details",
  "discovery",
  "feed",
]);
await mkdir("dist/.openai", { recursive: true });
await copyFile(".openai/hosting.json", "dist/.openai/hosting.json");
