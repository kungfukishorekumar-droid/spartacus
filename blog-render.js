/* ============================================================
   Blog renderer — pure functions: post data in, HTML strings out.
   No DOM, no window. Used in two places so they can never drift:
     - the browser (blog.js) for the listing and any page that was not
       pre-rendered, and
     - the build (tools/prerender-posts.mjs), which writes every article
       as a complete static HTML file.
   Exposed as window.SPBlogRender in the browser, module.exports in Node.
   ============================================================ */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SPBlogRender = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* Newest first. publishedTime is part of the key: several posts share a
     publishedDate, and sorting on the date alone left same-day posts in
     arbitrary order. */
  function postStamp(p) {
    var t = 0, m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(p.publishedTime || "");
    if (m) { var h = parseInt(m[1], 10) % 12; if (/PM/i.test(m[3])) h += 12; t = h * 60 + parseInt(m[2], 10); }
    return new Date(p.publishedDate).getTime() + t * 60000;
  }
  function sortPosts(list) { return list.slice().sort(function (a, b) { return postStamp(b) - postStamp(a); }); }

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  // what a browser's textContent would give for a small HTML fragment
  function textOf(html) {
    return String(html || "").replace(/<[^>]*>/g, "")
      .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); })
      .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
      .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  }
  function slugifyId(t) { return String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
  function postUrl(slug) { return "blog-post.html?slug=" + encodeURIComponent(slug); }
  function fmtDate(d) { try { return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return d || ""; } }
  function when(p) { return esc(fmtDate(p.publishedDate)) + (p.publishedTime ? " · " + esc(p.publishedTime) : ""); }

  /* reusable BlogImage (with graceful fallback) */
  function blogImage(img, opts, fallback) {
    opts = opts || {}; img = img || {};
    var fb = fallback || "images/fallback/blog-placeholder.webp";
    var cls = "bimg" + (opts.rounded === false ? "" : " rounded") + (opts.className ? " " + opts.className : "");
    var ph = '<span class="bimg-ph" style="display:none"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.6"/><path d="M5 17l5-4 4 3 3-2 2 2"/></svg><small>' + esc(img.title || opts.label || "Spartacus Martial Arts") + "</small></span>";
    var el = '<img src="' + esc(img.src) + '" alt="' + esc(img.alt || "") + '" title="' + esc(img.title || "") + '" loading="' + (opts.eager ? "eager" : "lazy") + '" decoding="async"' +
      ' onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src=\'' + fb + '\';}else{this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\';}">';
    return '<span class="' + cls + '"' + (opts.style ? ' style="' + opts.style + '"' : "") + ">" + el + ph + "</span>";
  }
  function metaLine(p) { return '<span class="blog-meta"><span>' + when(p) + '</span><i class="dot"></i><span>' + esc(p.readingTime || "") + "</span></span>"; }
  function badges(p) {
    return '<div class="blog-badges"><span class="badge badge-cat">' + esc(p.category) + "</span>" +
      (p.subcategory ? '<span class="badge badge-sub">' + esc(p.subcategory) + "</span>" : "") + "</div>";
  }
  function card(p, fb) {
    return '<article class="blog-card">' +
      '<a href="' + postUrl(p.slug) + '" aria-label="' + esc(p.title) + '">' + blogImage(p.thumbnailImage || p.featuredImage, { className: "" }, fb) + "</a>" +
      '<div class="blog-card-body">' + badges(p) +
        "<h3><a href=\"" + postUrl(p.slug) + "\">" + esc(p.title) + "</a></h3>" +
        "<p>" + esc(p.excerpt) + "</p>" + metaLine(p) +
        '<a class="blog-readmore" href="' + postUrl(p.slug) + '">Read Guide →</a>' +
      "</div></article>";
  }
  function featMini(p, fb) {
    return '<a class="feat-mini" href="' + postUrl(p.slug) + '">' + blogImage(p.thumbnailImage || p.featuredImage, { className: "" }, fb) +
      '<div class="fm-body"><span class="badge badge-cat" style="align-self:flex-start">' + esc(p.category) + "</span><h4>" + esc(p.title) + "</h4>" + metaLine(p) + "</div></a>";
  }

  /* ---------- the listing page ----------
     Everything blog.html shows on first paint, as strings, so the build can
     pre-render it and the browser renders the identical markup. */
  var LISTING_PAGE = 12;
  function featuredBlock(posts, fb) {
    var f = posts[0];
    if (!f) return "";
    return '<div class="feat-main"><a href="' + postUrl(f.slug) + '">' + blogImage(f.featuredImage, { eager: true }, fb) + "</a>" +
      '<div class="blog-card-body"><div class="blog-badges"><span class="badge badge-cat">Featured</span><span class="badge badge-sub">' + esc(f.category) + "</span></div>" +
      "<h3><a href=\"" + postUrl(f.slug) + "\">" + esc(f.title) + "</a></h3><p>" + esc(f.excerpt) + "</p>" + metaLine(f) +
      '<a class="blog-readmore" href="' + postUrl(f.slug) + '">Read Guide →</a></div></div>' +
      '<div class="feat-side">' + posts.slice(1, 4).map(function (p) { return featMini(p, fb); }).join("") + "</div>";
  }
  /* ---------- 3D training gear (drawn by arena3d.js) ----------
     Every stage holds a flat icon, which stays if 3D cannot run. */
  var ICONS = {
    dao: '<path d="M10 50L46 14l4 4L14 54z" fill="#e9c45a"/><path d="M46 14l6-6 4 4-6 6z" fill="#e11d2a"/><circle cx="16" cy="50" r="4" fill="#fff"/>',
    jian: '<path d="M30 6l2-4 2 4v36h-4z" fill="#fff"/><path d="M20 42h24v4H20z" fill="#e9c45a"/><path d="M30 46h4v12h-4z" fill="#e11d2a"/>',
    dummy: '<rect x="26" y="6" width="12" height="52" rx="3" fill="#e9c45a"/><path d="M10 20h44M12 34h40" stroke="#e11d2a" stroke-width="5" stroke-linecap="round"/>',
    boards: '<rect x="8" y="26" width="48" height="12" rx="2" fill="#fff"/><rect x="26" y="26" width="12" height="12" fill="#e11d2a"/><path d="M20 38l-6 14 12-8M44 38l6 14-12-8" fill="#e9c45a"/>',
    belt: '<path d="M6 24h52v9H6z" fill="#fff"/><path d="M29 30l-9 26M35 30l9 26" stroke="#fff" stroke-width="7"/><rect x="25" y="20" width="14" height="16" rx="3" fill="#e9c45a"/>',
    bag: '<path d="M32 4L22 18M32 4l10 14" stroke="#fff" stroke-width="2"/><rect x="20" y="18" width="24" height="40" rx="6" fill="#e11d2a"/><path d="M20 30h24M20 46h24" stroke="#e9c45a" stroke-width="3"/>',
    gloves: '<path d="M18 22c0-5 4-8 11-8s11 3 11 9v7c0 5-4 8-9 8h-5c-5 0-8-3-8-8z" fill="#e11d2a"/><path d="M40 26h5c3 0 5 2 5 5s-2 5-5 5h-5" fill="#a30f1a"/><path d="M20 40h18v10H20z" fill="#e9c45a"/>',
    helmet: '<path d="M14 34c0-14 7-22 18-22s18 8 18 22v18l-12 6V40h-4v-8h12M50 34" fill="#e9c45a"/><path d="M14 34v18l12 6V40h4v-8H18" fill="#b6892b"/><path d="M12 22C14 8 24 3 34 3c10 0 17 6 19 14-6-5-12-7-20-7s-15 4-21 12z" fill="#e11d2a"/>'
  };
  function stage(cls, model) {
    return '<div class="' + cls + '" data-a3="' + model + '" aria-hidden="true"><svg viewBox="0 0 64 64" fill="none">' + ICONS[model] + "</svg></div>";
  }
  var GEAR = { "Wushu Training": "dao", "Kungfu Wisdom": "dummy", "Karate Basics": "boards", "Kickboxing Fitness": "bag",
    "Self Defense": "gloves", "Women's Self Defense": "gloves", "Beginner Guide": "belt", "Kids Martial Arts": "belt", "Parent Guide": "belt",
    "Discipline & Confidence": "jian", "Chennai Martial Arts": "jian", "Athlete Mindset": "helmet", "Coach & Academy": "helmet" };
  var SUBGEAR = { "Judo Training": "belt", "Boxing Training": "gloves" };
  function gearFor(p) { return SUBGEAR[p.subcategory] || GEAR[p.category] || "helmet"; }

  /* Front page: eight topics, each shown by its own piece of gear. A tile
     works the matching category chip (blog.js); without JS it is a jump link. */
  var TOPICS = [["Wushu Training", "Wushu"], ["Kungfu Wisdom", "Kung Fu"], ["Karate Basics", "Karate"], ["Kickboxing Fitness", "Kickboxing"],
    ["Self Defense", "Self Defence"], ["Beginner Guide", "Beginners"], ["Discipline & Confidence", "Discipline"], ["Athlete Mindset", "Athlete Mindset"]];
  function topicTiles(posts) {
    return TOPICS.map(function (t) {
      var n = posts.filter(function (p) { return p.category === t[0]; }).length;
      if (!n) return "";
      return '<a class="blog-topic" href="#allArticles" data-topic="' + esc(t[0]) + '">' + stage("blog-topic-fig", GEAR[t[0]]) +
        "<b>" + esc(t[1]) + "</b><small>" + n + " guide" + (n === 1 ? "" : "s") + "</small></a>";
    }).join("");
  }

  function catChips(cats) {
    return '<button class="blog-chip active" data-cat="all">All</button>' +
      cats.map(function (c) { return '<button class="blog-chip" data-cat="' + esc(c.name) + '">' + esc(c.name) + "</button>"; }).join("");
  }
  function countText(n) { return n + " article" + (n === 1 ? "" : "s"); }
  function moreBlock(remaining) {
    return remaining > 0
      ? '<div><button type="button" id="blogMoreBtn">Load more articles</button><span class="more-left">' + remaining + " more</span></div>"
      : "";
  }
  function categoryRow(posts, cat, fb) {
    return posts.filter(function (p) { return p.category === cat; }).slice(0, 3).map(function (p) { return card(p, fb); }).join("");
  }
  /* Every guide, grouped by topic: one plain link each. The grid shows 12 at a
     time (the rest sit behind "Load more"), so without this a crawler reaching
     the blog's front page found only a handful of articles. */
  function archive(posts, cats) {
    var groups = cats.map(function (c) {
      var list = posts.filter(function (p) { return p.category === c.name; });
      if (!list.length) return "";
      return '<div class="arch-group"><h3>' + esc(c.name) + ' <span>' + list.length + "</span></h3><ul>" +
        list.map(function (p) { return '<li><a href="' + postUrl(p.slug) + '">' + esc(p.title) + "</a></li>"; }).join("") + "</ul></div>";
    }).join("");
    return '<details class="blog-archive"><summary>Browse all ' + posts.length + " guides by topic</summary>" +
      '<div class="arch-cols">' + groups + "</div></details>";
  }

  /* ---------- the article page ----------
     env: { site, mainSite, wa, fallback }  →  every piece of the page as HTML,
     plus the head data (title, meta, canonical, JSON-LD). */
  function buildDetail(p, posts, env) {
    env = env || {};
    var SITE = env.site, MAIN = env.mainSite, fb = env.fallback;
    var url = SITE + "/" + postUrl(p.slug);
    var img = (p.featuredImage && p.featuredImage.src) ? SITE + "/" + p.featuredImage.src : SITE + "/assets/og-cover.jpg";
    var title = p.seoTitle || (p.title + " | Spartacus Martial Arts Academy");
    var desc = p.seoDescription || p.excerpt;

    // body: quick answer + article content, inline images placed, h2 ids
    var content = p.content || "";
    (p.inlineImages || []).forEach(function (im) {
      var fig = '<figure class="bimg-fig">' + blogImage(im, { style: "aspect-ratio:16/9" }, fb) + (im.caption ? "<figcaption>" + esc(im.caption) + "</figcaption>" : "") + "</figure>";
      var h2s = [], re = /<h2\b/g, m;
      while ((m = re.exec(content))) h2s.push(m.index);
      var firstP = content.indexOf("</p>");
      if (im.placement === "after-introduction" && firstP > -1) {
        // after the article's first paragraph (not inside the Quick Answer box)
        content = content.slice(0, firstP + 4) + fig + content.slice(firstP + 4);
      } else if (im.placement === "middle-section" && h2s.length) {
        var at = h2s[Math.floor(h2s.length / 2)];
        content = content.slice(0, at) + fig + content.slice(at);
      } else {
        content += fig;
      }
    });
    var toc = [];
    content = content.replace(/<h2([^>]*)>([\s\S]*?)<\/h2>/g, function (_, attrs, inner) {
      var text = textOf(inner), id = slugifyId(text);
      toc.push('<a href="#' + id + '">' + esc(text) + "</a>");
      return '<h2' + attrs.replace(/\s+id="[^"]*"/, "") + ' id="' + id + '">' + inner + "</h2>";
    });
    var body = (p.quickAnswer ? '<div class="quick-answer"><p class="qa-label">Quick Answer</p><p>' + esc(p.quickAnswer) + "</p></div>" : "") + content;

    var rel = (p.relatedPosts || []).map(function (s) { return posts.filter(function (x) { return x.slug === s; })[0]; }).filter(Boolean);

    var jsonld = [{
      "@context": "https://schema.org", "@type": "BlogPosting", headline: p.title, description: p.excerpt,
      image: img, datePublished: p.publishedDate, dateModified: p.updatedDate || p.publishedDate, mainEntityOfPage: url,
      articleSection: p.category, keywords: (p.seoKeywords || []).join(", "),
      author: { "@type": "Person", name: p.author, jobTitle: p.authorRole },
      publisher: { "@type": "Organization", name: "Spartacus Martial Arts Academy", logo: { "@type": "ImageObject", url: SITE + "/assets/logo.png" } }
    }];
    if (p.faqs && p.faqs.length) jsonld.push({
      "@context": "https://schema.org", "@type": "FAQPage",
      mainEntity: p.faqs.map(function (f) { return { "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } }; })
    });
    jsonld.push({
      "@context": "https://schema.org", "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: MAIN + "/index.html" },
        { "@type": "ListItem", position: 2, name: "Blog", item: SITE + "/blog.html" },
        { "@type": "ListItem", position: 3, name: p.title, item: url }
      ]
    });
    jsonld.push({
      "@context": "https://schema.org", "@type": "Person", name: p.author,
      jobTitle: p.authorRole, worksFor: { "@type": "Organization", name: "Spartacus Martial Arts Academy" }, sameAs: ["https://www.instagram.com/kishorekumar.coach/"]
    });

    return {
      url: url, title: title, description: desc, image: img,
      keywords: (p.seoKeywords || []).concat(p.geoKeywords || []).join(", "),
      jsonld: jsonld,
      crumbs: '<a href="index.html">Home</a><span>/</span><a href="blog.html">Blog</a><span>/</span><a href="blog.html">' + esc(p.category) + "</a><span>/</span>" + esc(p.title),
      head: badges(p) + "<h1>" + esc(p.title) + "</h1><p class=\"post-excerpt\">" + esc(p.excerpt) + "</p>" +
        '<div class="post-byline"><span class="av">' + blogImage(p.authorImage, { rounded: false }, fb) + "</span><span>By <b>" + esc(p.author) + "</b></span><i class=\"dot\"></i><span>" + when(p) + "</span>" +
        (p.updatedDate && p.updatedDate !== p.publishedDate ? "<i class=\"dot\"></i><span>Updated " + esc(fmtDate(p.updatedDate)) + "</span>" : "") + "<i class=\"dot\"></i><span>" + esc(p.readingTime || "") + "</span></div>" + stage("post-gear", gearFor(p)),
      hero: blogImage(p.heroImage || p.featuredImage, { eager: true, style: "aspect-ratio:16/9" }, fb),
      body: body,
      toc: toc.length >= 2 ? '<p class="toc-label">On this page</p>' + toc.join("") : "",
      faq: (p.faqs && p.faqs.length) ? "<h2>Frequently Asked Questions</h2>" + p.faqs.map(function (f) {
        return '<div class="faq-item"><button class="faq-q">' + esc(f.question) + '<span class="pm"></span></button><div class="faq-a"><p>' + esc(f.answer) + "</p></div></div>";
      }).join("") : "",
      author: '<span class="av">' + blogImage(p.authorImage, { rounded: false }, fb) + "</span><div><b>" + esc(p.author) + "</b><span>" + esc(p.authorRole) + "</span><p style=\"color:var(--mist);font-size:.9rem;margin-top:8px\">Founder of Spartacus Martial Arts Academy, Chennai. Training kids, students, athletes and adults in Wushu, Kungfu, Karate, Boxing, Kickboxing, Judo, self-defence and athlete-mindset coaching.</p></div>",
      cta: stage("cta-gear", "helmet") + "<h3>Join Martial Arts Training in Chennai</h3><p>Looking for martial arts classes in Chennai? Spartacus Martial Arts Academy helps students build discipline, confidence, fitness, focus, and self-defense skills through structured training. Book a free trial class or message Coach Kishore on WhatsApp.</p>" +
        '<div class="hero-actions"><a class="btn btn-primary" href="' + esc(p.ctaLink) + '">' + esc(p.ctaText) + '</a>' +
        '<a class="btn btn-wa" href="' + esc(env.wa) + '" target="_blank" rel="noopener">WhatsApp Spartacus Academy</a>' +
        '<a class="btn btn-gold" href="tel:+919884599939">Talk to Coach Kishore</a></div>' +
        '<p class="post-disclaimer">This article is for general education. Martial arts training should be practiced under qualified supervision.</p>',
      related: rel.length ? '<div class="blog-wrap"><div class="blog-section-head"><h2>Related Guides</h2></div><div class="blog-grid">' + rel.map(function (r) { return card(r, fb); }).join("") + "</div></div>" : ""
    };
  }

  return { postStamp: postStamp, sortPosts: sortPosts, esc: esc, textOf: textOf, slugifyId: slugifyId, postUrl: postUrl,
           fmtDate: fmtDate, when: when, blogImage: blogImage, metaLine: metaLine, badges: badges, card: card, featMini: featMini,
           buildDetail: buildDetail,
           LISTING_PAGE: LISTING_PAGE, featuredBlock: featuredBlock, topicTiles: topicTiles, catChips: catChips, countText: countText,
           moreBlock: moreBlock, categoryRow: categoryRow, archive: archive };
});
