import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

// Keep the hosted entry point self-contained, but preserve readable ES modules.
const output = "dist/server";
await mkdir(output, { recursive: true });
await mkdir("dist/.openai", { recursive: true });
await copyFile(".openai/hosting.json", "dist/.openai/hosting.json");
for (const name of ["feed", "matching", "curated"]) {
  await copyFile(`src/${name}.mjs`, `${output}/${name}.mjs`);
}
const assets = {};
for (const [route, file] of Object.entries({
  "/": "index.html",
  "/style.css": "style.css",
  "/app.js": "app.js",
})) {
  assets[route] = await readFile(`src/${file}`, "utf8");
}
await writeFile(
  `${output}/assets.mjs`,
  "export default " + JSON.stringify(assets) + ";\n",
);
await copyFile("src/worker.mjs", `${output}/index.js`);
