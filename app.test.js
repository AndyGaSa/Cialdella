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
  const project = "https://ejfapcgmmbgdxakzqkfe.supabase.co/storage/v1/object/";
  expect(methods.toStoragePath(path)).toBe(path);
  expect(methods.toStoragePath(project + "sign/media/" + path + "?token=sample")).toBe(path);
  expect(methods.toStoragePath(project + "public/media/" + path)).toBe(path);
  expect(methods.toStoragePath("https://example.org/photo.jpg")).toBe("");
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
  const values = { cialdella_posts: [1], cialdella_likes: { andy: [2] }, cialdella_restaurants: [3] };
  const state = { readCache: (k) => values[k] };
  methods.loadCachedData.call(state);
  expect([state.posts, state.likesOwner, state.likes, state.restaurants]).toEqual([[1], "andy", [2], [3]]);
});
test("Invalid password recovery requests do not start a network operation", async () => {
  const state = { forgotPasswordEmail: " " };
  await methods.sendPasswordResetEmail.call(state);
  expect(state.forgotPasswordError).toBeTruthy();
  expect(state.isSendingReset).toBeFalsy();
});
