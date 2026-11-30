/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const items = app.findCollectionByNameOrId("items");
  if (!items) return;

  if (!items.fields.getByName("is_cancellation")) {
    items.fields.add(new BoolField({ name: "is_cancellation" }));
    app.save(items);
  }
}, (app) => {
  const items = app.findCollectionByNameOrId("items");
  if (!items) return;

  const field = items.fields.getByName("is_cancellation");
  if (field) {
    items.fields.removeById(field.id);
    app.save(items);
  }
});
