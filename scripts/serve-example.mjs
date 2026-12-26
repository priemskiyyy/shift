import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const port = Number.parseInt(process.env.EXAMPLE_PORT ?? "4190", 10);

const root = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../examples/expo/dist",
);

const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".ttf": "font/ttf",
};

const server = createServer((request, response) => {
  const requested = normalize(
    decodeURIComponent(
      new URL(request.url ?? "/", "http://localhost").pathname,
    ),
  );

  const file = join(root, requested);

  const served =
    file.startsWith(root) && existsSync(file) && statSync(file).isFile()
      ? file
      : join(root, "index.html");

  response.writeHead(200, {
    "content-type": types[extname(served)] ?? "application/octet-stream",
  });
  createReadStream(served).pipe(response);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Serving the Dispatch web build on http://127.0.0.1:${port}`);
});
