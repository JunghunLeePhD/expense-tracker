/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  // 1. Items Collection
  const items = new Collection({
    type: "base",
    name: "items",
    listRule: "",
    viewRule: "",
    createRule: "",
    updateRule: "",
    deleteRule: "",
    fields: [
      { name: "currency", type: "text" },
      { name: "country", type: "text" },
      { name: "date", type: "text" },
      { name: "kind", type: "text" },
      { name: "method", type: "text" },
      { name: "owner", type: "text" },
      { name: "price", type: "number" },
      { name: "memo", type: "text" }
    ]
  });
  app.save(items);

  // 2. Options Collection
  const options = new Collection({
    type: "base",
    name: "options",
    listRule: "",
    viewRule: "",
    createRule: "",
    updateRule: "",
    deleteRule: "",
    fields: [
      { name: "category", type: "text", required: true },
      { name: "option", type: "text", required: true }
    ]
  });
  app.save(options);

  // 3. Seed Default Category Options
  const defaultOptions = [
    // Currency
    { category: "Currency", option: "Korea" },
    { category: "Currency", option: "USA" },
    { category: "Currency", option: "Japan" },
    { category: "Currency", option: "Europe" },
    // Kind (Expense types)
    { category: "Kind", option: "Food" },
    { category: "Kind", option: "Living" },
    { category: "Kind", option: "Transport" },
    { category: "Kind", option: "Shopping" },
    { category: "Kind", option: "Utility" },
    { category: "Kind", option: "Medical" },
    { category: "Kind", option: "Etc" },
    // Method (Payment)
    { category: "Method", option: "Card" },
    { category: "Method", option: "Cash" },
    { category: "Method", option: "Transfer" },
    // Owner (Family members)
    { category: "Owner", option: "Dad" },
    { category: "Owner", option: "Mom" },
    { category: "Owner", option: "Family" },
    { category: "Owner", option: "User" }
  ];

  for (const opt of defaultOptions) {
    const rec = new Record(options, opt);
    app.save(rec);
  }
}, (app) => {
  const items = app.findCollectionByNameOrId("items");
  if (items) app.delete(items);
  const options = app.findCollectionByNameOrId("options");
  if (options) app.delete(options);
});
