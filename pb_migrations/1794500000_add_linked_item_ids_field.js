/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("items");
  if (!collection.fields.getByName("linked_item_ids")) {
    collection.fields.add(new TextField({ name: "linked_item_ids" }));
    app.save(collection);
  }
}, (app) => {
  const collection = app.findCollectionByNameOrId("items");
  const field = collection.fields.getByName("linked_item_ids");
  if (field) {
    collection.fields.removeById(field.id);
    app.save(collection);
  }
});
