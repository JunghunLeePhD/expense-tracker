/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const items = app.findCollectionByNameOrId("items");
  if (!items) return;

  const fieldsToAdd = [
    new TextField({ name: "installment_group" }),
    new NumberField({ name: "installment_index" }),
    new NumberField({ name: "installment_total" }),
    new NumberField({ name: "installment_total_price" })
  ];

  let changed = false;
  for (const field of fieldsToAdd) {
    if (!items.fields.getByName(field.name)) {
      items.fields.add(field);
      changed = true;
    }
  }
  if (changed) app.save(items);
}, (app) => {
  const items = app.findCollectionByNameOrId("items");
  if (!items) return;
  
  const fieldsToRemove = ["installment_group", "installment_index", "installment_total", "installment_total_price"];
  let changed = false;
  for (const name of fieldsToRemove) {
    const field = items.fields.getByName(name);
    if (field) {
      items.fields.removeById(field.id);
      changed = true;
    }
  }
  if (changed) app.save(items);
});