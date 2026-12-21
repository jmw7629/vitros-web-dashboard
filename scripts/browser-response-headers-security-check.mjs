import fs from "node:fs";

// Keep this gate intentionally dependency-free so it can run before install/build work.
// Source of truth: the self-hosted nginx web server block. Every location that sets its
// own add_header must repeat the full set, because nginx does not inherit server-level
// add_header directives into such locations.
const CONFIG = "deploy/self-host/nginx-vitros.conf";
const conf = fs.readFileSync(CONFIG, "utf8").replace(/#.*$/gm, "");

if (fs.existsSync("vercel.json")) {
  throw new Error("vercel.json is retired; browser headers live in the self-host nginx config");
}

/** Extracts the web server block (the one that serves dist/). */
function serverBlocks(text) {
  const blocks = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    if (depth === 0 && /^server\s*\{/.test(text.slice(i, i + 20)) && (i === 0 || /\s/.test(text[i - 1]))) {
      start = text.indexOf("{", i);
      depth = 1;
      i = start;
      continue;
    }
    if (depth > 0) {
      if (text[i] === "{") depth++;
      if (text[i] === "}") {
        depth--;
        if (depth === 0) blocks.push(text.slice(start + 1, i));
      }
    }
  }
  return blocks;
}

const web = serverBlocks(conf).find((block) => /\broot\s+\S*dist\s*;/.test(block));
if (!web) throw new Error(`${CONFIG}: web server block serving dist/ is missing`);

/** Splits a block into its own directives and nested location bodies. */
function scopes(block) {
  const locations = [];
  let own = "";
  let depth = 0;
  let current = "";
  for (let i = 0; i < block.length; i++) {
    const ch = block[i];
    if (depth === 0 && /^location\s/.test(block.slice(i, i + 9)) && (i === 0 || /\s/.test(block[i - 1]))) {
      const open = block.indexOf("{", i);
      depth = 1;
      current = "";
      i = open;
      continue;
    }
    if (depth > 0) {
      if (ch === "{") depth++;
      if (ch === "}") {
        depth--;
        if (depth === 0) {
          locations.push(current);
          continue;
        }
      }
      current += ch;
    } else {
      own += ch;
    }
  }
  return { own, locations };
}

function headersOf(text) {
  const map = new Map();
  for (const match of text.matchAll(/add_header\s+([A-Za-z-]+)\s+"([^"]*)"\s+always\s*;/g)) {
    map.set(match[1].toLowerCase(), match[2]);
  }
  return map;
}

function verify(headers, where) {
  const get = (name) => {
    const value = headers.get(name.toLowerCase());
    if (!value) throw new Error(`${where}: required security header is missing: ${name}`);
    return value;
  };

  const hsts = get("Strict-Transport-Security");
  const maxAge = Number(/(?:^|;)\s*max-age=(\d+)/i.exec(hsts)?.[1] || 0);
  if (!Number.isSafeInteger(maxAge) || maxAge < 31536000) {
    throw new Error(`${where}: HSTS max-age must be at least one year`);
  }
  if (!/(?:^|;)\s*includeSubDomains(?:;|$)/i.test(hsts)) {
    throw new Error(`${where}: HSTS must cover subdomains`);
  }

  const csp = get("Content-Security-Policy");
  for (const directive of ["base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'", "upgrade-insecure-requests"]) {
    if (!csp.split(";").some((entry) => entry.trim() === directive)) {
      throw new Error(`${where}: CSP missing invariant: ${directive}`);
    }
  }
  for (const forbidden of ["'unsafe-eval'", "frame-ancestors *", "object-src *", "base-uri *"]) {
    if (csp.includes(forbidden)) throw new Error(`${where}: CSP contains unsafe relaxation: ${forbidden}`);
  }

  const exact = {
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-frame-options": "DENY",
    "x-xss-protection": "0",
    "x-dns-prefetch-control": "off",
    "origin-agent-cluster": "?1",
    "permissions-policy": "camera=(self), microphone=(), geolocation=()",
  };
  for (const [name, expected] of Object.entries(exact)) {
    if (get(name) !== expected) throw new Error(`${where}: ${name} must remain ${expected}`);
  }
}

const { own, locations } = scopes(web);
verify(headersOf(own), "web server");
for (const body of locations) {
  if (/add_header/.test(body)) verify(headersOf(body), "location with its own add_header");
}

if (!/location\s+\/\s*\{\s*try_files\s+\$uri\s+\/index\.html;/.test(web)) {
  throw new Error(`${CONFIG}: SPA fallback (try_files $uri /index.html) is required for deep links`);
}
if (!/location\s*=\s*\/sw\.js[\s\S]*?no-cache, no-store, must-revalidate/.test(web)) {
  throw new Error(`${CONFIG}: /sw.js must be served with no-cache so app updates reach installed phones`);
}

console.log("BROWSER_RESPONSE_HEADERS_SECURITY=PASS");
