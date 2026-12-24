/* ============================================================
   Builds dist-blog/ — everything that gets deployed to
   blog.spartacusmartialarts.com

   Run:  node tools/build-blog-site.mjs

   The blog host serves ONLY the blog. Links to Programs / About /
   Contact are rewritten to the main domain at runtime by site-base.js,
   so there is no duplicated content between the two hosts.
   ============================================================ */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { prerenderPosts } from "./prerender-posts.mjs";
import { prerenderListing } from "./prerender-listing.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "dist-blog");
const BLOG = "https://blog.spartacusmartialarts.com";
const MAIN = "https://spartacusmartialarts.com";

const FILES = [
  "blog.html", "blog-post.html",
  "site-base.js", "app.js", "analytics.js", "track.js",
  "blog-render.js", "blog.js", "blog-lead.js", "ux.js", "fx.js", "arena3d.js", "belt3d.js",
  "styles.css", "blog.css", "ux.css", "fx.css", "arena3d.css", "belt3d.css",
  "content.json", "llms.txt", "favicon.ico"
];
const DIRS = ["data", "fonts", "assets", "images"];

/* ---------- helpers ---------- */
function rmrf(p) { fs.rmSync(p, { recursive: true, force: true }); }
function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}

/* ---------- read every post by executing the data files ---------- */
function loadPosts() {
  const win = { BLOG_POSTS: [], BLOG_CATEGORIES: [] };
  const sandbox = { window: win, document: { createElement: () => ({}) }, encodeURIComponent };
  const dataFiles = fs.readdirSync(path.join(ROOT, "data"))
    .filter(f => f.endsWith(".js"))
    .sort((a, b) => (a === "blogData.js" ? -1 : b === "blogData.js" ? 1 : a.localeCompare(b)));
  for (const f of dataFiles) {
    const code = fs.readFileSync(path.join(ROOT, "data", f), "utf8");
    // eslint-disable-next-line no-new-func
    new Function("window", "document", "encodeURIComponent", code)(
      sandbox.window, sandbox.document, sandbox.encodeURIComponent
    );
  }
  loadPosts.categories = win.BLOG_CATEGORIES;
  loadPosts.whatsapp = win.BLOG_WHATSAPP;   // the article CTA's WhatsApp link, as the browser uses it
  return win.BLOG_POSTS;
}

/* ---------- build ---------- */
rmrf(OUT);
fs.mkdirSync(OUT, { recursive: true });

for (const f of FILES) {
  if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
  else console.warn("  ! missing:", f);
}
for (const d of DIRS) {
  if (fs.existsSync(path.join(ROOT, d))) copyDir(path.join(ROOT, d), path.join(OUT, d));
}

/* blog.html ships a hard-coded canonical for the main domain — repoint it */
{
  const p = path.join(OUT, "blog.html");
  let html = fs.readFileSync(p, "utf8");
  // The listing is served at the bare root (DirectoryIndex blog.html), so that
  // is the canonical URL — one clean address, no redirect.
  html = html.replaceAll(`${MAIN}/blog.html`, `${BLOG}/`);
  html = html.replace(
    '<meta property="og:type" content="website" />',
    `<meta property="og:type" content="website" />\n<meta property="og:url" content="${BLOG}/" />`
  );
  fs.writeFileSync(p, html);
}

/* ---------- cache-bust the post data ----------
   The blog host caches .js for a week (max-age=604800). The data/*.js files
   change on every publish, so without a version in the URL a returning
   visitor keeps their cached copy and simply does not see new articles for
   up to seven days. Stamp them with a hash of their own contents, so the
   URL changes exactly when the data changes — and never otherwise. */
{
  const dataDir = path.join(OUT, "data");
  const names = fs.readdirSync(dataDir).filter(f => f.endsWith(".js")).sort();
  const h = crypto.createHash("md5");
  for (const n of names) h.update(fs.readFileSync(path.join(dataDir, n)));
  const ver = h.digest("hex").slice(0, 10);

  for (const page of ["blog.html", "blog-post.html"]) {
    const p = path.join(OUT, page);
    if (!fs.existsSync(p)) continue;
    let html = fs.readFileSync(p, "utf8");
    html = html.replace(/src="(data\/[^"?]+\.js)(\?[^"]*)?"/g, `src="$1?v=${ver}"`);
    fs.writeFileSync(p, html);
  }
  console.log("  data cache-bust version:", ver);
}

/* ---------- cache-bust the top-level CSS/JS the same way ----------
   These carry a hand-written ?v= stamp in the source HTML, which means a
   change to blog.js or blog.css only reaches visitors if someone remembers
   to bump it by hand. That was missed once already (a blog.js fix shipped
   but browsers kept the cached copy for a week). Stamp each asset with a
   hash of its own bytes instead, so bumping is automatic and exact. */
{
  const assets = ["styles.css","blog.css","ux.css","fx.css","app.js","blog-render.js","blog.js",
                  "blog-lead.js","ux.js","fx.js","analytics.js","track.js","site-base.js","arena3d.css","arena3d.js","belt3d.css","belt3d.js"];
  const vers = {};
  for (const a of assets) {
    const f = path.join(OUT, a);
    if (!fs.existsSync(f)) continue;
    vers[a] = crypto.createHash("md5").update(fs.readFileSync(f)).digest("hex").slice(0, 10);
  }
  for (const page of ["blog.html", "blog-post.html"]) {
    const p = path.join(OUT, page);
    if (!fs.existsSync(p)) continue;
    let html = fs.readFileSync(p, "utf8");
    for (const [a, v] of Object.entries(vers)) {
      const esc = a.replace(".", "\\.");
      html = html.replace(new RegExp(`(href|src)="${esc}(\\?[^"]*)?"`, "g"), `$1="${a}?v=${v}"`);
    }
    fs.writeFileSync(p, html);
  }
  console.log("  asset cache-bust: per-file content hashes applied");
}

/* ---------- sitemap: every article, on the blog host ---------- */
const posts = loadPosts();

/* ---------- pre-render every article (see tools/prerender-posts.mjs) ---------- */
{
  const r = prerenderPosts({ root: ROOT, out: OUT, posts, site: BLOG, mainSite: MAIN, wa: loadPosts.whatsapp || "https://wa.me/919884599939" });
  console.log(`  pre-rendered ${r.count} articles to posts/ (avg ${r.avgWords} words of body text each)`);
}
{
  const r = prerenderListing({ root: ROOT, out: OUT, posts, cats: loadPosts.categories || [], mainSite: MAIN });
  console.log(`  pre-rendered the listing: ${r.links} article links on the blog's front page`);
}
posts.sort((a, b) => new Date(b.publishedDate) - new Date(a.publishedDate));
const changed = p => p.updatedDate || p.publishedDate;
const newest = posts.map(changed).sort().pop() || new Date().toISOString().slice(0, 10);

const urls = [
  `  <url><loc>${BLOG}/</loc><lastmod>${newest}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>`,
  ...posts.map(p =>
    `  <url><loc>${BLOG}/blog-post.html?slug=${p.slug}</loc><lastmod>${changed(p)}</lastmod><priority>0.7</priority></url>`)
];
fs.writeFileSync(path.join(OUT, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`);

/* ---------- robots.txt for the blog host ---------- */
fs.writeFileSync(path.join(OUT, "robots.txt"), `# Spartacus Martial Arts Blog — ${BLOG}
# Every article is open to search engines and answer engines.

User-agent: *
Allow: /

# ---- Answer / AI engines (GEO) ----
User-agent: GPTBot
Allow: /
User-agent: OAI-SearchBot
Allow: /
User-agent: ChatGPT-User
Allow: /
User-agent: PerplexityBot
Allow: /
User-agent: Perplexity-User
Allow: /
User-agent: ClaudeBot
Allow: /
User-agent: Claude-User
Allow: /
User-agent: Claude-SearchBot
Allow: /
User-agent: Google-Extended
Allow: /
User-agent: Applebot-Extended
Allow: /
User-agent: meta-externalagent
Allow: /
User-agent: CCBot
Allow: /

Sitemap: ${BLOG}/sitemap.xml
`);

/* ---------- .htaccess for the blog host ---------- */
fs.writeFileSync(path.join(OUT, ".htaccess"), `# ============================================================
# SPARTACUS BLOG — ${BLOG}
# Generated by tools/build-blog-site.mjs — edit the script, not this file.
# ============================================================

# The blog listing IS the front page of this host.
DirectoryIndex blog.html

# Hostinger drops a "coming soon" default.php into a new subdomain's document
# root. DirectoryIndex already hides it, but deny it outright so it can never
# be reached or indexed at /default.php.
<FilesMatch "^default\\.php$">
  Require all denied
</FilesMatch>

# ---- 0. FORCE HTTPS — first, so it always redirects the URL the visitor
# asked for. (Placed after the article rewrite, it redirected http visitors
# to the internal posts/<slug>.html path. Caught by a local Apache test.) ----
RewriteEngine On
RewriteCond %{HTTPS} off
RewriteCond %{HTTP:X-Forwarded-Proto} !https
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

# ---- 0b. PRE-RENDERED ARTICLES ----
# Every article exists as a complete static file, posts/<slug>.html, built by
# tools/prerender-posts.mjs. The public URL stays blog-post.html?slug=<slug>:
# this is an INTERNAL rewrite (no redirect), so canonicals, links, sitemap
# and rankings are unchanged. An unknown slug finds no file and gets a real
# 404 (served by ErrorDocument below).
RewriteEngine On
RewriteCond %{QUERY_STRING} (?:^|&)slug=([a-z0-9-]+)(?:&|$)
RewriteRule ^blog-post\\.html$ posts/%1.html [L]
# Someone asking for posts/<slug>.html directly gets the real URL instead,
# so the files can never be indexed as duplicates. THE_REQUEST is the
# browser's own request line, which the internal rewrite above never
# changes - so this cannot loop.
RewriteCond %{THE_REQUEST} \\s/posts/([a-z0-9-]+)\\.html[\\s?]
RewriteRule ^posts/ /blog-post.html?slug=%1 [R=301,L]

# ---- 1. BLOCK DOTFILES & SOURCE ----
<FilesMatch "(^\\.env|\\.env$|\\.env\\.)">
  Require all denied
</FilesMatch>
<FilesMatch "^\\.">
  Require all denied
</FilesMatch>
RewriteEngine On
RewriteRule (^|/)node_modules/ - [F,L]

# ---- 2. SECURITY HEADERS ----
<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set X-Frame-Options "DENY"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set Strict-Transport-Security "max-age=63072000; includeSubDomains"
</IfModule>


# ---- 4. COMPRESSION ----
<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/css application/javascript
  AddOutputFilterByType DEFLATE application/json image/svg+xml
</IfModule>

# ---- 5. CACHING ----
<IfModule mod_headers.c>
  <FilesMatch "\\.(webp|png|jpe?g|gif|svg|ico|woff2?)$">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>
  <FilesMatch "\\.(css|js)$">
    Header set Cache-Control "public, max-age=604800"
  </FilesMatch>
  <FilesMatch "\\.(html|json)$">
    Header set Cache-Control "public, max-age=600, must-revalidate"
  </FilesMatch>
</IfModule>

# ---- 6. MIME TYPES ----
<IfModule mod_mime.c>
  AddType image/webp .webp
  AddType application/json .json
  AddType font/woff2 .woff2
</IfModule>

# ---- 7. 404 → the blog listing ----
ErrorDocument 404 /blog.html
`);

/* ---------- report ---------- */
function walk(dir) {
  let n = 0, bytes = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = walk(p); n += r.n; bytes += r.bytes; }
    else { n++; bytes += fs.statSync(p).size; }
  }
  return { n, bytes };
}
const { n, bytes } = walk(OUT);
console.log(`dist-blog/ built — ${posts.length} articles in the sitemap`);
console.log(`             ${n} files, ${(bytes / 1024 / 1024).toFixed(1)} MB`);
