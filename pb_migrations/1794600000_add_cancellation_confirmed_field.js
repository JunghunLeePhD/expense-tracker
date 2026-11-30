/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("items");
  if (!collection.fields.getByName("is_cancellation_confirmed")) {
    collection.fields.add(new BoolField({ name: "is_cancellation_confirmed" }));
    app.save(collection);
  }
}, (app) => {
  const collection = app.findCollectionByNameOrId("items");
  const field = collection.fields.getByName("is_cancellation_confirmed");
  if (field) {
    collection.fields.removeById(field.id);
    app.save(collection);
  }
});
