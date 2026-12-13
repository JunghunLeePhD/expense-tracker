/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook to serve the Demo subpage directly at GET /demo
 * without redirecting to /demo/ or /demo.html.
 */
routerAdd("GET", "/demo", (e) => {
  const candidates = [
    $filepath.join(__hooks, "..", "public", "demo", "index.html"),
    "/pb/pb_public/demo/index.html",
    "./public/demo/index.html"
  ];

  for (let i = 0; i < candidates.length; i++) {
    try {
      const rawBytes = $os.readFile(candidates[i]);
      const html = toString(rawBytes);
      e.response.header().set("Cache-Control", "no-store");
      return e.html(200, html);
    } catch (_) {}
  }

  return e.string(404, "Demo page not found");
});
