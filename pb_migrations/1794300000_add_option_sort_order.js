/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const options = app.findCollectionByNameOrId("options");
  if (!options) return;

  if (!options.fields.getByName("sort_order")) {
    options.fields.add(new NumberField({ name: "sort_order" }));
    app.save(options);
  }

  const records = app.findAllRecords("options");
  records.sort((a, b) => {
    const catA = String(a.getString("category") || "").toLowerCase();
    const catB = String(b.getString("category") || "").toLowerCase();
    if (catA !== catB) return catA.localeCompare(catB);
    return String(a.getString("option") || "").localeCompare(String(b.getString("option") || ""));
  });

  const counters = {};
  for (const rec of records) {
    const rawCat = String(rec.getString("category") || "").toLowerCase();
    const normCat = rawCat === "country" ? "currency" : rawCat;
    counters[normCat] = (counters[normCat] || 0) + 1;
    if (!rec.getInt("sort_order")) {
      rec.set("sort_order", counters[normCat]);
      app.save(rec);
    }
  }
}, (app) => {
  const options = app.findCollectionByNameOrId("options");
  if (!options) return;

  const field = options.fields.getByName("sort_order");
  if (field) {
    options.fields.removeById(field.id);
    app.save(options);
  }
});
