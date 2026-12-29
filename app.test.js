import { test, expect, mock, afterEach } from "bun:test";
mock.module("@supabase/supabase-js", () => ({ createClient: () => ({}) }));
const { default: app } = await import("./app.js");
const methods = app.methods;
afterEach(() => {
  delete globalThis.localStorage;
});
test("Recovery mode clears messages and address on return to sign in", () => {
  const state = {
    forgotPasswordMode: true,
    forgotPasswordEmail: "test@example.org",
    forgotPasswordError: "error",
    forgotPasswordMessage: "sent",
  };
  methods.toggleForgotPassword.call(state);
  expect(state.forgotPasswordMode).toBe(false);
  expect([state.forgotPasswordEmail, state.forgotPasswordError, state.forgotPasswordMessage]).toEqual([
    "",
    "",
    "",
  ]);
});
test("Only stored media paths and project URLs are re-signed", () => {
  const path = "likes/abc/test.jpg";
  const legacy = "https://ejfapcgmmbgdxakzqkfe.supabase.co/storage/v1/";
  const selfHosted = "https://api.fcialdella.blog/storage/v1/";
  const homelab = "https://cialdella-api.andygarcia.dev/storage/v1/";
  expect(methods.toStoragePath(path)).toBe(path);
  for (const base of [legacy, selfHosted, homelab]) {
    expect(methods.toStoragePath(base + "object/sign/media/" + path + "?token=x")).toBe(path);
    expect(methods.toStoragePath(base + "object/public/media/" + path)).toBe(path);
    expect(methods.toStoragePath(base + "object/authenticated/media/" + path)).toBe(path);
    expect(methods.toStoragePath(base + "render/image/public/media/" + path + "?width=800")).toBe(path);
  }
  // Relative signed URL as returned by self-hosted Storage, and encoded segments.
  expect(methods.toStoragePath("/storage/v1/object/sign/media/" + path + "?token=x")).toBe(path);
  expect(methods.toStoragePath(legacy + "object/public/media/likes/a%20b/foto%20%C3%B1.jpg")).toBe(
    "likes/a b/foto ñ.jpg",
  );
  // Never re-sign external, preview, other-bucket or traversal values.
  expect(methods.toStoragePath("https://example.org/photo.jpg")).toBe("");
  expect(
    methods.toStoragePath("https://api.fcialdella.blog.evil.example/storage/v1/object/public/media/" + path),
  ).toBe("");
  expect(methods.toStoragePath(legacy + "object/public/other/" + path)).toBe("");
  expect(methods.toStoragePath("blob:https://fcialdella.blog/1234")).toBe("");
  expect(methods.toStoragePath("data:image/png;base64,AAAA")).toBe("");
  expect(methods.toStoragePath("../secret.jpg")).toBe("");
  expect(methods.toStoragePath("likes/../../secret.jpg")).toBe("");
  expect(methods.toStoragePath("")).toBe("");
  expect(methods.toStoragePath(null)).toBe("");
});
test("Hydration re-signs legacy URLs and never falls back to the old host", async () => {
  const legacyUrl =
    "https://ejfapcgmmbgdxakzqkfe.supabase.co/storage/v1/object/sign/media/likes/a.jpg?token=old";
  const ok = {
    toStoragePath: methods.toStoragePath,
    signMediaPath: async (path) => "https://api.fcialdella.blog/storage/v1/object/sign/media/" + path,
  };
  expect((await methods.hydrateMediaItem.call(ok, { url: legacyUrl })).url).toContain("api.fcialdella.blog");
  expect((await methods.hydrateLikeItem.call(ok, { image_url: legacyUrl })).image_path).toBe("likes/a.jpg");
  const failing = { toStoragePath: methods.toStoragePath, signMediaPath: async () => "" };
  expect((await methods.hydrateMediaItem.call(failing, { url: legacyUrl })).url).toBe("");
  expect((await methods.hydrateLikeItem.call(failing, { image_url: legacyUrl })).image_url).toBe("");
  // External images are left untouched.
  const external = { url: "https://example.org/photo.jpg" };
  expect(await methods.hydrateMediaItem.call(failing, external)).toEqual(external);
});
test("Stale and corrupted cache entries are ignored", () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (k) => storage.get(k),
    setItem: (k, v) => storage.set(k, v),
    removeItem: (k) => storage.delete(k),
  };
  methods.writeCache("key", [1, 2]);
  expect(methods.readCache("key")).toEqual([1, 2]);
  storage.set("key", JSON.stringify({ ts: Date.now() - 301000, data: [3] }));
  expect(methods.readCache("key")).toBeNull();
  storage.set("key", "invalid");
  expect(methods.readCache("key")).toBeNull();
  methods.clearCache("key");
  expect(storage.has("key")).toBe(false);
});
test("Posts, paired likes and restaurant memories remain separate", () => {
  const values = {
    [methods.cacheKey("posts")]: [1],
    [methods.cacheKey("likes")]: { andy: [2] },
    [methods.cacheKey("restaurants")]: [3],
  };
  const state = {
    readCache: (k) => values[k],
    cacheKey: methods.cacheKey,
    purgeStaleCaches: () => {},
  };
  methods.loadCachedData.call(state);
  expect([state.posts, state.likesOwner, state.likes, state.restaurants]).toEqual([[1], "andy", [2], [3]]);
});
test("Invalid password recovery requests do not start a network operation", async () => {
  const state = { forgotPasswordEmail: " " };
  await methods.sendPasswordResetEmail.call(state);
  expect(state.forgotPasswordError).toBeTruthy();
  expect(state.isSendingReset).toBeFalsy();
});

test("Cache is namespaced by endpoint and stale entries are purged", () => {
  expect(methods.cacheKey("posts")).toStartWith("cialdella:v2:");
  expect(methods.cacheKey("posts")).toEndWith(":posts");
  const storage = new Map([
    ["cialdella_posts", "legacy"],
    ["cialdella:v2:old.example:posts", "other-endpoint"],
    [methods.cacheKey("posts"), "current"],
    ["sb-legacy-auth-token", "session"],
    ["unrelated", "keep"],
  ]);
  globalThis.localStorage = {
    get length() {
      return storage.size;
    },
    key: (i) => [...storage.keys()][i] ?? null,
    getItem: (k) => storage.get(k),
    setItem: (k, v) => storage.set(k, v),
    removeItem: (k) => storage.delete(k),
  };
  methods.purgeStaleCaches.call({ storageAvailable: methods.storageAvailable });
  expect([...storage.keys()].sort()).toEqual(
    [methods.cacheKey("posts"), "sb-legacy-auth-token", "unrelated"].sort(),
  );
});
