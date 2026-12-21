import { build } from "esbuild";
import fs from "node:fs";
const result = await build({
  entryPoints: ["main.js"],
  bundle: true,
  loader: { ".glb": "binary" },
  format: "esm",
  write: false,
  minify: true,
  legalComments: "inline",
});

let html = fs.readFileSync("template.html", "utf8");
for (let font of ["anton", "barlow-condensed"]) {
  const dir = "node_modules/@fontsource/" + font;
  html = html
    .replace(
      "@" + font,
      fs.readFileSync(
        dir +
          "/files/" +
          font +
          "-latin-" +
          (font === "anton" ? 400 : 700) +
          "-normal.woff2",
        "base64",
      ),
    )
    .replace(
      "</head>",
      () =>
        "<!-- " + fs.readFileSync(dir + "/LICENSE", "utf8") + " -->\n</head>",
    );
}
html = html.replace(
  "</head>",
  () =>
    "<!-- " +
    fs.readFileSync("node_modules/three/LICENSE", "utf8") +
    " -->\n</head>",
);
fs.writeFileSync(
  "index.html",
  html.replace(
    /<script type="module" src="main.js"><\/script>/,
    () => '<script type="module">' + result.outputFiles[0].text + "</script>",
  ),
);
