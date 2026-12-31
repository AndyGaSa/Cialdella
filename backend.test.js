import { test, expect } from "bun:test";
import {
  createBackend,
  mapLike,
  mapPost,
  parseResetToken,
  sortRestaurants,
  visitDateToPocketBase,
} from "./backend.js";

// Minimal in-memory stand-in for the official PocketBase JS SDK surface that
// backend.js uses. It records every call so tests can assert the exact
// collection operations, filters and file-field modifiers.
function fakePocketBase(seed = {}) {
  const store = new Map(
    Object.entries(seed).map(([name, rows]) => [name, new Map(rows.map((r) => [r.id, r]))]),
  );
  const calls = [];
  let seq = 0;
  const pb = {
    calls,
    authStore: {
      isValid: true,
      record: { id: "userandy0000001", person_key: "andy" },
      clear() {
        this.isValid = false;
        this.record = null;
      },
    },
    filter(expr, params) {
      return expr.replace(/\{:(\w+)\}/g, (_, key) => `"${params[key]}"`);
    },
    files: {
      async getToken() {
        calls.push(["files.getToken"]);
        return "file-token";
      },
      getURL(record, filename, options = {}) {
        return `https://pb.example/api/files/${record.collectionName}/${record.id}/${filename}?token=${options.token}`;
      },
    },
    collection(name) {
      if (!store.has(name)) store.set(name, new Map());
      const rows = store.get(name);
      const applyPayload = (record, payload) => {
        for (const [key, value] of Object.entries(payload)) {
          if (key.endsWith("+")) {
            const field = key.slice(0, -1);
            const added = value.map((file) => `up-${file.name}`);
            record[field] = [...(record[field] || []), ...added];
          } else if (key.endsWith("-")) {
            const field = key.slice(0, -1);
            record[field] = (record[field] || []).filter((file) => !value.includes(file));
          } else if (value && typeof value === "object" && "name" in value && "size" in value) {
            record[key] = `up-${value.name}`;
          } else {
            record[key] = value === null ? "" : value;
          }
        }
        return record;
      };
      return {
        async getList(page, size, options) {
          calls.push([name + ".getList", page, size, options]);
          return {
            page,
            totalItems: rows.size,
            totalPages: Math.ceil(rows.size / size),
            items: [...rows.values()].slice((page - 1) * size, page * size),
          };
        },
        async getFullList(options = {}) {
          calls.push([`${name}.getFullList`, options]);
          return [...rows.values()].map((row) => ({ ...row }));
        },
        async getOne(id) {
          calls.push([`${name}.getOne`, id]);
          const row = rows.get(id);
          if (!row) throw Object.assign(new Error("not found"), { status: 404 });
          return { ...row };
        },
        async create(payload, options = {}) {
          calls.push([`${name}.create`, payload, options]);
          seq += 1;
          const record = applyPayload(
            { id: `${name}${seq}`.padEnd(15, "0"), collectionName: name, media_files: [], photo_files: [] },
            payload,
          );
          rows.set(record.id, record);
          return { ...record };
        },
        async update(id, payload, options = {}) {
          calls.push([`${name}.update`, id, payload, options]);
          const record = applyPayload({ ...rows.get(id) }, payload);
          rows.set(id, record);
          return { ...record };
        },
        async delete(id) {
          calls.push([`${name}.delete`, id]);
          rows.delete(id);
          return true;
        },
        async authWithPassword(email, password) {
          calls.push([`${name}.authWithPassword`, email, password]);
          return { record: { id: "userandy0000001", person_key: "andy" } };
        },
        async authRefresh() {
          calls.push([`${name}.authRefresh`]);
          if (pb.refreshError) throw pb.refreshError;
          return { record: pb.authStore.record };
        },
        async requestPasswordReset(email) {
          calls.push([`${name}.requestPasswordReset`, email]);
        },
        async confirmPasswordReset(token, password, confirm) {
          calls.push([`${name}.confirmPasswordReset`, token, password, confirm]);
        },
      };
    },
  };
  return pb;
}

const users = [
  { id: "userandy0000001", collectionName: "users", person_key: "andy" },
  { id: "userfiona000001", collectionName: "users", person_key: "fiona" },
];

test("Post mapping builds protected file URLs and keeps external media", () => {
  const pb = fakePocketBase();
  const post = mapPost(
    pb,
    {
      id: "post00000000001",
      collectionName: "posts",
      legacy_id: "11111111-2222-3333-4444-555555555555",
      title: "hola",
      body: "<p>x</p>",
      status: "published",
      owner: "userandy0000001",
      created: "2026-12-01 10:00:00.000Z",
      updated: "2026-12-02 10:00:00.000Z",
      media_files: ["foto_abc.jpg"],
      media: [
        {
          file: "foto_abc.jpg",
          type: "image",
          caption: "pie",
          legacy_path: "uuid/foto.jpg",
          external_url: "",
        },
        { file: "", type: "image", caption: "", legacy_path: "", external_url: "https://example.org/a.jpg" },
        { file: "gone.jpg", type: "video", caption: "", legacy_path: "uuid/gone.mp4", external_url: "" },
      ],
    },
    "file-token",
  );
  expect(post.created_at).toBe("2026-12-01T10:00:00.000Z");
  expect(post.media[0].url).toBe(
    "https://pb.example/api/files/posts/post00000000001/foto_abc.jpg?token=file-token",
  );
  expect(post.media[0].legacy_path).toBe("uuid/foto.jpg");
  expect(post.media[1].url).toBe("https://example.org/a.jpg");
  // A metadata entry whose file is not on the record never gets a URL.
  expect(post.media[2].url).toBe("");
});

test("Like mapping resolves the person relation and external image fallback", () => {
  const pb = fakePocketBase();
  const like = mapLike(
    pb,
    {
      id: "like00000000001",
      collectionName: "likes",
      title: "t",
      description: "d",
      image: "",
      external_image_url: "https://example.org/like.jpg",
      expand: { person: { person_key: "fiona" } },
      created: "2026-12-01 10:00:00.000Z",
      updated: "2026-12-01 10:00:00.000Z",
    },
    "file-token",
  );
  expect(like.person).toBe("fiona");
  expect(like.image_url).toBe("https://example.org/like.jpg");
  expect(like.image_path).toBe("");
});

test("Restaurants sort by visit date with undated last", () => {
  const sorted = sortRestaurants([
    { id: "a", visit_date: null, created_at: "2026-01-03T00:00:00Z" },
    { id: "b", visit_date: "2026-01-01", created_at: "2026-01-01T00:00:00Z" },
    { id: "c", visit_date: "2026-02-01", created_at: "2026-01-02T00:00:00Z" },
  ]);
  expect(sorted.map((item) => item.id)).toEqual(["c", "b", "a"]);
  expect(visitDateToPocketBase("2026-02-01")).toBe("2026-02-01 00:00:00.000Z");
  expect(visitDateToPocketBase("")).toBeNull();
});

test("Reset token is read from the fragment, with query fallback", () => {
  expect(parseResetToken("#reset_token=abc123", "")).toBe("abc123");
  expect(parseResetToken("", "?reset_token=def456")).toBe("def456");
  expect(parseResetToken("#type=recovery&access_token=x", "")).toBe("");
  expect(parseResetToken("", "")).toBe("");
});

test("Likes are filtered through the person relation with one file token", async () => {
  const pb = fakePocketBase({
    users,
    likes: [
      {
        id: "like00000000001",
        collectionName: "likes",
        title: "t",
        description: "d",
        image: "foto_abc.jpg",
        expand: { person: { person_key: "fiona" } },
        created: "2026-12-01 10:00:00.000Z",
        updated: "2026-12-01 10:00:00.000Z",
      },
    ],
  });
  const backend = createBackend(pb);
  const likes = await backend.listLikes("fiona");
  expect(likes[0].person).toBe("fiona");
  expect(likes[0].image_url).toContain("token=file-token");
  const listCall = pb.calls.find(([name]) => name === "likes.getFullList");
  expect(listCall[1]).toEqual({
    filter: 'person.person_key = "fiona"',
    sort: "-created",
    expand: "person",
  });
  expect(pb.calls.filter(([name]) => name === "files.getToken")).toHaveLength(1);
});

test("Saving a new post sets the owner, uploads files and stores ordered metadata", async () => {
  const pb = fakePocketBase({ users });
  const backend = createBackend(pb);
  const file = new File(["x"], "foto.jpg", { type: "image/jpeg" });
  const saved = await backend.savePost({
    id: null,
    title: "hola",
    body: "<p>x</p>",
    status: "draft",
    pendingMedia: [
      { type: "image", file, name: "foto.jpg", caption: "pie" },
      { type: "image", url: "https://example.org/ext.jpg", caption: "" },
    ],
  });
  const create = pb.calls.find(([name]) => name === "posts.create");
  expect(create[1].owner).toBe("userandy0000001");
  const upload = pb.calls.find(([name, , payload]) => name === "posts.update" && payload["media_files+"]);
  expect(upload[2]["media_files+"]).toEqual([file]);
  expect(saved.media.map((item) => [item.path, item.caption, item.external_url])).toEqual([
    ["up-foto.jpg", "pie", ""],
    ["", "", "https://example.org/ext.jpg"],
  ]);
  expect(saved.media[0].url).toContain("token=file-token");
});

test("Editing a post removes dropped files with the minus modifier", async () => {
  const pb = fakePocketBase({
    users,
    posts: [
      {
        id: "post00000000001",
        collectionName: "posts",
        title: "old",
        body: "x",
        status: "published",
        owner: "userandy0000001",
        media_files: ["keep.jpg", "drop.jpg"],
        media: [
          { file: "keep.jpg", type: "image", caption: "", legacy_path: "u/keep.jpg", external_url: "" },
          { file: "drop.jpg", type: "image", caption: "", legacy_path: "u/drop.jpg", external_url: "" },
        ],
        created: "2026-12-01 10:00:00.000Z",
        updated: "2026-12-01 10:00:00.000Z",
      },
    ],
  });
  const backend = createBackend(pb);
  const saved = await backend.savePost({
    id: "post00000000001",
    title: "new",
    body: "y",
    status: "published",
    pendingMedia: [{ type: "image", path: "keep.jpg", legacy_path: "u/keep.jpg", caption: "" }],
  });
  const finalUpdate = pb.calls.filter(([name]) => name === "posts.update").at(-1);
  expect(finalUpdate[2]["media_files-"]).toEqual(["drop.jpg"]);
  expect(saved.media).toHaveLength(1);
  expect(saved.media[0].legacy_path).toBe("u/keep.jpg");
});

test("Saving a like resolves person_key to the user relation", async () => {
  const pb = fakePocketBase({ users });
  const backend = createBackend(pb);
  const file = new File(["x"], "like.png", { type: "image/png" });
  await backend.saveLike({
    id: null,
    title: "t",
    description: "d",
    personKey: "fiona",
    imageFile: file,
    keepImage: false,
    externalUrl: "",
  });
  const create = pb.calls.find(([name]) => name === "likes.create");
  expect(create[1].person).toBe("userfiona000001");
  expect(create[1].image).toBe(file);

  // Clearing the image sends null and drops the legacy path.
  await backend.saveLike({
    id: "like00000000001",
    title: "t",
    description: "d",
    personKey: "andy",
    imageFile: null,
    keepImage: false,
    externalUrl: "",
  });
  const update = pb.calls.find(([name]) => name === "likes.update");
  expect(update[2].image).toBeNull();
  expect(update[2].legacy_image_path).toBe("");
});

test("Saving a restaurant converts the visit date and syncs photos", async () => {
  const pb = fakePocketBase({ users });
  const backend = createBackend(pb);
  const file = new File(["x"], "plato.jpg", { type: "image/jpeg" });
  const saved = await backend.saveRestaurant({
    id: null,
    name: "sitio",
    place: "mollet",
    description: "rico",
    score: 4.5,
    visitDate: "2026-05-17",
    pendingPhotos: [{ type: "image", file, name: "plato.jpg", caption: "" }],
  });
  const create = pb.calls.find(([name]) => name === "restaurants.create");
  expect(create[1].visit_date).toBe("2026-05-17 00:00:00.000Z");
  expect(saved.photos[0].path).toBe("up-plato.jpg");
});

test("Session refresh clears a rejected token but survives network errors", async () => {
  const pb = fakePocketBase({ users });
  const backend = createBackend(pb);
  expect((await backend.session()).person_key).toBe("andy");

  pb.refreshError = Object.assign(new Error("offline"), { status: 0 });
  expect((await backend.session()).person_key).toBe("andy");
  expect(pb.authStore.isValid).toBe(true);

  pb.refreshError = Object.assign(new Error("unauthorized"), { status: 401 });
  expect(await backend.session()).toBeNull();
  expect(pb.authStore.isValid).toBe(false);
});

test("Auth operations delegate to the users collection", async () => {
  const pb = fakePocketBase({ users });
  const backend = createBackend(pb);
  await backend.signIn("iam@andygarcia.dev", "secret");
  await backend.requestPasswordReset("iam@andygarcia.dev");
  await backend.confirmPasswordReset("token123", "new-password");
  expect(pb.calls.map(([name]) => name)).toEqual([
    "users.authWithPassword",
    "users.requestPasswordReset",
    "users.confirmPasswordReset",
  ]);
  expect(pb.calls[2].slice(1)).toEqual(["token123", "new-password", "new-password"]);
  expect(pb.authStore.isValid).toBe(false);
});

test("The post index is projected and never requests a protected file token", async () => {
  const pb = fakePocketBase({ posts: [{ id: "post1", title: "hello", body: "text" }] });
  const backend = createBackend(pb);
  const posts = await backend.listPosts();
  expect(posts.items[0].title).toBe("hello");
  expect(pb.calls).toEqual([
    ["posts.getList", 1, 5, { sort: "-created,-id", fields: "id,title,body,status,owner,created,updated" }],
  ]);
});

test("Returning users load the posts index and refresh authentication in parallel", async () => {
  const pb = fakePocketBase({ posts: [{ id: "post1", title: "hello" }] });
  const backend = createBackend(pb);
  const pending = backend.initialSession();
  expect(pb.calls.map(([name]) => name)).toEqual(["posts.getList", "users.authRefresh"]);
  const result = await pending;
  expect(result.record.id).toBe(pb.authStore.record.id);
  expect((await result.posts).items[0].title).toBe("hello");
});

test("A rejected session must not expose prefetched posts", async () => {
  const pb = fakePocketBase({ posts: [{ id: "post1", title: "private" }] });
  pb.refreshError = Object.assign(new Error("unauthorized"), { status: 401 });
  const backend = createBackend(pb);
  expect(await backend.initialSession()).toEqual({ record: null, posts: null });
  expect(pb.authStore.isValid).toBe(false);
  pb.calls.length = 0;
  expect(await backend.initialSession()).toEqual({ record: null, posts: null });
  expect(pb.calls).toHaveLength(0);
});

test("Concurrent protected media loads share a short-lived token for the same user", async () => {
  const pb = fakePocketBase({ users });
  const backend = createBackend(pb);
  await Promise.all([backend.listLikes("fiona"), backend.listRestaurants()]);
  await backend.listLikes("andy");
  expect(pb.calls.filter(([name]) => name === "files.getToken")).toHaveLength(1);
  pb.authStore.record = users[1];
  await backend.listLikes("fiona");
  expect(pb.calls.filter(([name]) => name === "files.getToken")).toHaveLength(2);
});

test("Post pages keep a final partial page and stop at its end", async () => {
  const backend = createBackend(
    fakePocketBase({ posts: Array.from({ length: 71 }, (_, i) => ({ id: String(i), title: String(i) })) }),
  );
  const first = await backend.listPosts();
  expect(first.items).toHaveLength(5);
  expect(first.totalPages).toBe(15);
  expect(first.nextPage).toBe(2);
  const last = await backend.listPosts(15);
  expect(last.items).toHaveLength(1);
  expect(last.nextPage).toBeNull();
});

test("Desktop pages contain fifteen posts and clamp at the final partial page", async () => {
  const backend = createBackend(
    fakePocketBase({ posts: Array.from({ length: 71 }, (_, i) => ({ id: String(i) })) }),
  );
  const first = await backend.listPosts(1, 15);
  expect(first.items).toHaveLength(15);
  expect(first.totalPages).toBe(5);
  expect((await backend.listPosts(5, 15)).items).toHaveLength(11);
});

test("Restaurant badge uses total count without pulling media", async () => {
  const pb = fakePocketBase({ restaurants: [{ id: "a" }, { id: "b" }] });
  expect(await createBackend(pb).countRestaurants()).toBe(2);
  expect(pb.calls).toEqual([["restaurants.getList", 1, 1, { fields: "id" }]]);
});

test("Wishlist creates for signed-in owner and exposes profiles distinctly", async () => {
  const pb = fakePocketBase({
    restaurant_wishlist: [
      { id: "a", name: "Ramen", owner: "userandy0000001", expand: { owner: { person_key: "andy" } } },
      { id: "b", name: "Pizza", owner: "userfiona000001", expand: { owner: { person_key: "fiona" } } },
    ],
  });
  const api = createBackend(pb);
  expect((await api.listRestaurantWishlist()).map((item) => item.person)).toEqual(["andy", "fiona"]);
  const a = await api.addRestaurantWish({ name: "  Sushi ", place: " BCN ", note: " Probar " });
  expect(a.owner).toBe("userandy0000001");
  expect(a.name).toBe("Sushi");
  pb.authStore.record = { id: "userfiona000001", person_key: "fiona" };
  const b = await api.addRestaurantWish({ name: "Pasta", place: "", note: "" });
  expect(b.owner).toBe("userfiona000001");
  await api.removeRestaurantWish(b.id);
  expect((await api.listRestaurantWishlist()).some((item) => item.id === b.id)).toBe(false);
  expect(pb.calls.some((call) => call[0].startsWith("restaurants."))).toBe(false);
});

test("Yearbook: Fiona always, Andy only in preview, others never", async () => {
  const pb = fakePocketBase({ posts: [], restaurants: [], likes: [] });
  const api = createBackend(pb);
  await expect(api.yearbook()).rejects.toThrow("Sesión caducada");
  expect((await api.yearbook(true)).posts).toEqual([]);
  pb.authStore.record = { id: "userfiona000001", person_key: "fiona" };
  expect((await api.yearbook()).posts).toEqual([]);
  pb.authStore.record = { id: "archive00000001", person_key: "archive" };
  await expect(api.yearbook(true)).rejects.toThrow("Sesión caducada");
});

test("Yearbook keeps the original protected MP4 and adds its WebM alternative without adding a story", async () => {
  const id = "abcdefghijklmno";
  const file = "wrapped26_" + id + "_mp4_1234567890.webm";
  const pb = fakePocketBase({
    posts: [
      {
        id,
        collectionName: "posts",
        status: "published",
        media_files: ["video.mp4"],
        media: [{ type: "video", file: "video.mp4" }],
      },
      { id: "other", collectionName: "posts", status: "published", media_files: [file], media: [] },
    ],
    restaurants: [],
    likes: [],
  });
  const { posts } = await createBackend(pb).yearbook(true);
  const clip = posts.find((p) => p.id === id).media[0];
  expect(clip.sources.mp4).toBe(clip.url);
  expect(clip.sources.webm).toContain(file);
  expect(posts.find((p) => p.id === "other").media).toHaveLength(0);
});
