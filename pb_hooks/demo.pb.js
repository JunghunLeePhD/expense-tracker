/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook to serve the Demo subpage directly at GET /demo
 * without redirecting to /demo/ or /demo.html.
 */
routerAdd("GET", "/demo", (e) => {
  const pbShared = require(`${__hooks}/pb_shared.js`);
  const demoPath = pbShared.resolveExistingPath($os, [
    $filepath.join(__hooks, "..", "public", "demo", "index.html"),
    "/pb/pb_public/demo/index.html",
    "./public/demo/index.html"
  ]);

  if (demoPath) {
    try {
      const html = toString($os.readFile(demoPath));
      e.response.header().set("Cache-Control", "no-store");
      return e.html(200, html);
    } catch (_) {}
  }

  return e.string(404, "Demo page not found");
});
