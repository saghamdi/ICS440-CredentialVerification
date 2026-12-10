// Minimal static web server for the frontend (no extra packages needed).
// Usage (from the project folder):  npm start   ->  open http://localhost:8080
//
// MetaMask and the camera (QR scanning) only work on http://localhost or
// https pages, not on files opened by double-clicking, so we serve the
// project folder over http://localhost.

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PORT = Number(process.env.PORT) || 8080;

const TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".map": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon"
};

// Only these top-level folders are served to the browser.
const ALLOWED = ["frontend", "crypto", "deployment", "tests", "node_modules", "evidence"];

createServer(async (req, res) => {
    try {
        let path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);

        if (path === "/" || path === "/frontend") {
            res.writeHead(302, { Location: "/frontend/" });
            return res.end();
        }

        const top = path.split("/")[1];
        if (!ALLOWED.includes(top)) {
            res.writeHead(404);
            return res.end("Not found");
        }

        let file = resolve(join(ROOT, path));
        if (!file.startsWith(ROOT + sep)) {
            res.writeHead(403);
            return res.end("Forbidden");
        }

        if ((await stat(file)).isDirectory()) {
            file = join(file, "index.html");
        }

        const data = await readFile(file);
        res.writeHead(200, {
            "Content-Type": TYPES[extname(file)] || "application/octet-stream",
            "Cache-Control": "no-store"
        });
        res.end(data);
    } catch {
        res.writeHead(404);
        res.end("Not found");
    }
}).listen(PORT, "127.0.0.1", () => {
    console.log(`Credential verification website running.`);
    console.log(`Open http://localhost:${PORT} in Chrome (with MetaMask).`);
    console.log(`Press Ctrl+C to stop.`);
});
