import { test, expect, mock, afterEach } from "bun:test";
mock.module("pocketbase", () => ({
  default: class {
    constructor() {
      this.authStore = { isValid: false, record: null, clear() {} };
      this.files = { getToken: async () => "", getURL: () => "" };
    }
    autoCancellation() {}
    collection() {
      return {};
    }
    filter(expr) {
      return expr;
    }
  },
}));
const { default: app } = await import("./app.js");
const methods = app.methods;
afterEach(() => {
  delete globalThis.localStorage;
  delete globalThis.window;
  delete globalThis.document;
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
test("Cache is namespaced by backend and previous-backend entries are purged", () => {
  expect(methods.cacheKey("posts")).toStartWith("cialdella:v4:");
  expect(methods.cacheKey("posts")).toEndWith(":posts");
  expect(methods.cacheKey.call({ currentUserId: "andy" }, "posts")).not.toBe(
    methods.cacheKey.call({ currentUserId: "fiona" }, "posts"),
  );
  const storage = new Map([
    ["cialdella_posts", "legacy"],
    ["cialdella:v2:cialdella-api.andygarcia.dev:posts", "supabase-era"],
    ["cialdella:v3:old.example:posts", "other-backend"],
    ["cialdella:v3:cialdella-api.andygarcia.dev:posts", "old-unscoped"],
    [methods.cacheKey("posts"), "current"],
    ["pocketbase_auth", "session"],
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
    [methods.cacheKey("posts"), "pocketbase_auth", "unrelated"].sort(),
  );
});
test("A reset link opens recovery mode and the token leaves the URL", () => {
  let replacedUrl = "";
  globalThis.window = {
    location: { hash: "#reset_token=abc123", search: "", pathname: "/" },
    history: {
      replaceState: (_state, _title, url) => {
        replacedUrl = url;
      },
    },
  };
  globalThis.document = { title: "CIALDELLA" };
  const state = {
    clearRecoveryUrl: methods.clearRecoveryUrl,
    gateUnlocked: true,
    forgotPasswordMode: true,
  };
  methods.startRecoveryFromUrl.call(state);
  expect(state.gateUnlocked).toBe(false);
  expect(state.forgotPasswordMode).toBe(false);
  expect(state.recoveryMode).toBe(true);
  expect(state.recoveryReady).toBe(true);
  expect(state.recoveryToken).toBe("abc123");
  expect(replacedUrl).toBe("/");
});
test("Cancelling recovery clears the token and both passwords", () => {
  const state = {
    recoveryPassword: "test-password",
    recoveryPasswordConfirm: "test-password",
    recoveryToken: "test-token",
    recoveryMode: true,
    recoveryReady: true,
    recoveryError: "error",
    recoveryMessage: "message",
  };
  methods.cancelRecovery.call(state);
  expect(state).toEqual({
    recoveryPassword: "",
    recoveryPasswordConfirm: "",
    recoveryToken: "",
    recoveryMode: false,
    recoveryReady: false,
    recoveryError: "",
    recoveryMessage: "",
  });
});

test("Recovery passwords must be at least 8 characters and match", async () => {
  const short = { recoveryPassword: "short", recoveryPasswordConfirm: "short", recoveryToken: "abc" };
  await methods.submitRecoveryPassword.call(short);
  expect(short.recoveryError).toContain("8 caracteres");

  const mismatch = {
    recoveryPassword: "long-enough",
    recoveryPasswordConfirm: "different-password",
    recoveryToken: "abc",
  };
  await methods.submitRecoveryPassword.call(mismatch);
  expect(mismatch.recoveryError).toContain("no coinciden");
});

test("Initial app load requests posts plus a tiny restaurant count and reuses a prefetched result", () => {
  const pending = Promise.resolve({ items: [] });
  const calls = [];
  globalThis.window = {
    matchMedia: () => ({ addEventListener() {} }),
    addEventListener() {},
  };
  const state = {
    initialPosts: pending,
    setLikesTheme() {},
    setLikesEmojis() {},
    loadCachedData() {},
    loadPosts(value) {
      calls.push(value);
    },
    loadRestaurantCount() {
      calls.push("restaurant count");
    },
    loadLikes() {
      throw new Error("Likes should load on navigation");
    },
    loadRestaurants() {
      throw new Error("Restaurants should load on navigation");
    },
  };
  methods.initializeApp.call(state);
  expect(calls).toEqual([pending, "restaurant count"]);
  expect(state.initialPosts).toBeNull();
});

test("Likes and restaurant screens open before their data requests resolve", async () => {
  const state = {
    likesOwner: "fiona",
    view: "list",
    async loadLikes(person) {
      expect(this.view).toBe("likes");
      expect(person).toBe("fiona");
    },
    async loadRestaurants() {
      expect(this.view).toBe("restaurants");
    },
  };
  await methods.goLikesList.call(state, { type: "click" });
  await methods.goRestaurantsList.call(state);
});
