/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // Idempotent: never replace an existing collection or modify other schemas.
    let existing;
    try {
      existing = app.findCollectionByNameOrId("restaurant_wishlist");
    } catch (_) {}
    if (existing) return;
    const users = app.findCollectionByNameOrId("users");
    const auth = '@request.auth.id != ""';
    const collection = new Collection({
      type: "base",
      name: "restaurant_wishlist",
      listRule: auth,
      viewRule: auth,
      createRule: auth + " && @request.body.owner = @request.auth.id",
      updateRule: null,
      deleteRule: auth + " && owner = @request.auth.id",
      fields: [
        { name: "name", type: "text", required: true, min: 1, max: 160 },
        { name: "place", type: "text", max: 240 },
        { name: "note", type: "text", max: 500 },
        {
          name: "owner",
          type: "relation",
          collectionId: users.id,
          required: true,
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
    });
    app.save(collection);
  },
  () => {
    // Preserve wishlist entries on application rollback. Removing the data
    // is a separate, explicitly authorised operation.
  },
);
