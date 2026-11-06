/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const items = app.findCollectionByNameOrId("items");
  if (items) {
    if (!items.fields.getByName("currency")) {
      items.fields.add(new TextField({ name: "currency" }));
      app.save(items);
    }
    try {
      app.db().newQuery("UPDATE items SET currency = country WHERE (currency = '' OR currency IS NULL) AND (country IS NOT NULL AND country != '')").execute();
    } catch (_) {}
  }

  try {
    app.db().newQuery("UPDATE options SET category = 'Currency' WHERE LOWER(category) = 'country'").execute();
  } catch (_) {}
}, (app) => {
  const items = app.findCollectionByNameOrId("items");
  if (items) {
    const currencyField = items.fields.getByName("currency");
    if (currencyField) {
      items.fields.removeById(currencyField.id);
      app.save(items);
    }
  }
});
