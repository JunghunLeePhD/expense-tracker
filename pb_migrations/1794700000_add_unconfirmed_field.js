/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("items");
  if (!collection.fields.getByName("is_unconfirmed")) {
    collection.fields.add(new BoolField({ name: "is_unconfirmed" }));
    app.save(collection);
  }
}, (app) => {
  const collection = app.findCollectionByNameOrId("items");
  const field = collection.fields.getByName("is_unconfirmed");
  if (field) {
    collection.fields.removeById(field.id);
    app.save(collection);
  }
});
