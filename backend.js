// Private renditions are separate from the attachments shown in the editor.
const wrappedVariant = /^wrapped26_([a-z0-9]{15})_(mov|tik|mp4)_[a-z0-9]+\.(mp4|webm)$/i;
import PocketBase from "pocketbase";

// Production PocketBase origin (cutover 2026-12-29). Caddy routes only
// /api/* on this host to PocketBase; the Supabase auth/rest/storage routes
// on the same host remain as the frozen rollback backend. No API key is
// needed or used; access is controlled by the collection API rules, see
// POCKETBASE.md.
export const POCKETBASE_URL = "https://cialdella-api.andygarcia.dev";

export function errorMessage(error) {
  return error?.response?.message || error?.message || "Error inesperado";
}

function asError(error) {
  if (error instanceof Error && error.message) return error;
  const wrapped = new Error(errorMessage(error));
  wrapped.status = error?.status || 0;
  return wrapped;
}

// PocketBase dates look like "2026-12-29 10:00:00.000Z"; normalise to ISO so
// every browser (including Safari) parses them the same way.
export function isoDate(value) {
  return typeof value === "string" ? value.replace(" ", "T") : value || "";
}

export function visitDateToPocketBase(value) {
  return value ? `${String(value).slice(0, 10)} 00:00:00.000Z` : null;
}

// The reset email template links to https://fcialdella.blog/#reset_token=…
// (fragment, so the token is not sent to the static host). A query parameter
// is accepted as a fallback for template experiments.
export function parseResetToken(hash = "", search = "") {
  const fromHash = new URLSearchParams(String(hash).replace(/^#/, "")).get("reset_token");
  if (fromHash) return fromHash;
  return new URLSearchParams(String(search).replace(/^\?/, "")).get("reset_token") || "";
}

function mediaView(pb, record, meta, files, fileToken) {
  const items = Array.isArray(meta) ? meta : [];
  const stored = Array.isArray(files) ? files : [];
  return items.map((item) => {
    const file = typeof item?.file === "string" ? item.file : "";
    const externalUrl = typeof item?.external_url === "string" ? item.external_url : "";
    const url =
      file && stored.includes(file) && fileToken
        ? pb.files.getURL(record, file, { token: fileToken })
        : externalUrl;
    return {
      type: item?.type || "image",
      caption: item?.caption || "",
      // `path` is the PocketBase filename on the owning record (not a
      // storage-bucket path); `legacy_path` only records where the file
      // lived in Supabase Storage before the migration.
      path: file,
      legacy_path: item?.legacy_path || "",
      external_url: externalUrl,
      url,
    };
  });
}

export function mapPost(pb, record, fileToken) {
  return {
    id: record.id,
    legacy_id: record.legacy_id || "",
    title: record.title || "",
    body: record.body || "",
    status: record.status || "draft",
    owner: record.owner || "",
    media: mediaView(pb, record, record.media, record.media_files, fileToken),
    created_at: isoDate(record.created),
    updated_at: isoDate(record.updated),
  };
}

export function mapLike(pb, record, fileToken) {
  const externalUrl = record.external_image_url || "";
  const imageUrl =
    record.image && fileToken ? pb.files.getURL(record, record.image, { token: fileToken }) : externalUrl;
  return {
    id: record.id,
    legacy_id: record.legacy_id || "",
    title: record.title || "",
    description: record.description || "",
    person: record.expand?.person?.person_key || "",
    image_url: imageUrl,
    image_path: record.image || "",
    external_image_url: externalUrl,
    legacy_image_path: record.legacy_image_path || "",
    created_at: isoDate(record.created),
    updated_at: isoDate(record.updated),
  };
}

export function mapRestaurant(pb, record, fileToken) {
  return {
    id: record.id,
    legacy_id: record.legacy_id || "",
    name: record.name || "",
    place: record.place || "",
    description: record.description || "",
    score: Number(record.score || 0),
    photos: mediaView(pb, record, record.photos, record.photo_files, fileToken),
    visit_date: record.visit_date ? String(record.visit_date).slice(0, 10) : null,
    created_at: isoDate(record.created),
    updated_at: isoDate(record.updated),
  };
}

// Restaurants sort by visit date (newest first, undated last), then creation.
// Done client-side so empty PocketBase dates cannot jump to the top.
export function sortRestaurants(items) {
  return [...items].sort((a, b) => {
    if (a.visit_date && b.visit_date && a.visit_date !== b.visit_date) {
      return a.visit_date < b.visit_date ? 1 : -1;
    }
    if (Boolean(a.visit_date) !== Boolean(b.visit_date)) return a.visit_date ? -1 : 1;
    return a.created_at < b.created_at ? 1 : -1;
  });
}

export function createBackend(pb) {
  let peoplePromise = null;

  let fileTokenState = null;

  function resetAuthCaches() {
    peoplePromise = null;
    fileTokenState = null;
  }

  async function fileToken() {
    const userId = pb.authStore.record?.id;
    if (!pb.authStore.isValid || !userId) return "";
    if (fileTokenState?.userId === userId && fileTokenState.expiresAt > Date.now()) {
      return fileTokenState.promise;
    }
    const state = { userId, expiresAt: Infinity, promise: null };
    state.promise = Promise.resolve()
      .then(() => pb.files.getToken())
      .then((token) => {
        state.expiresAt = Date.now() + 5 * 60 * 1000;
        return pb.authStore.isValid && pb.authStore.record?.id === userId ? token : "";
      })
      .catch(() => {
        if (fileTokenState === state) fileTokenState = null;
        return "";
      });
    fileTokenState = state;
    return state.promise;
  }

  async function refreshSession() {
    if (!pb.authStore.isValid) return null;
    try {
      const { record } = await pb.collection("users").authRefresh();
      return record;
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        pb.authStore.clear();
        resetAuthCaches();
        return null;
      }
      return pb.authStore.record || null;
    }
  }

  async function listPosts(page = 1, perPage = 5) {
    perPage = perPage === 15 ? 15 : 5;
    try {
      const result = await pb.collection("posts").getList(page, perPage, {
        sort: "-created,-id",
        fields: "id,title,body,status,owner,created,updated",
      });
      return {
        items: result.items.map((record) => mapPost(pb, record, "")),
        page: result.page,
        perPage,
        totalPages: Math.max(1, result.totalPages),
        nextPage: result.page < result.totalPages ? result.page + 1 : null,
      };
    } catch (error) {
      throw asError(error);
    }
  }

  async function initialSession(perPage = 5) {
    const userId = pb.authStore.record?.id;
    if (!pb.authStore.isValid || !userId) return { record: null, posts: null };
    const posts = listPosts(1, perPage).then(
      (result) => result,
      (error) => ({ error }),
    );
    const record = await refreshSession();
    return { record, posts: record?.id === userId ? posts : null };
  }

  async function listPeople() {
    if (!peoplePromise) {
      peoplePromise = pb
        .collection("users")
        .getFullList({ fields: "id,person_key" })
        .then((records) => new Map(records.map((record) => [record.person_key, record.id])))
        .catch((error) => {
          peoplePromise = null;
          throw asError(error);
        });
    }
    return peoplePromise;
  }

  async function personId(personKey) {
    const people = await listPeople();
    const id = people.get(personKey);
    if (!id) throw new Error(`No encontré a la persona «${personKey}»`);
    return id;
  }

  // Upload new files onto the owning record, drop removed ones and persist
  // the ordered metadata (type/caption/external URL) that describes them.
  // Mirrors the old two-step save: scalar record first, media second. If the
  // media step fails the record exists and the error is surfaced; retrying
  // from the editor reuses the same record id when editing.
  async function syncMedia(collection, record, fileField, metaField, pending) {
    const currentFiles = Array.isArray(record[fileField]) ? record[fileField] : [];
    const keep = pending.filter((item) => !item.file && item.path).map((item) => item.path);
    const missing = keep.filter((file) => !currentFiles.includes(file));
    if (missing.length) {
      throw new Error("Algún archivo ya no está en el servidor. Recarga la página y vuelve a intentarlo.");
    }
    const removed = currentFiles.filter((file) => !keep.includes(file) && !wrappedVariant.test(file));
    const newItems = pending.filter((item) => item.file);

    let added = [];
    if (newItems.length) {
      const updated = await pb
        .collection(collection)
        .update(record.id, { [`${fileField}+`]: newItems.map((item) => item.file) });
      const updatedFiles = Array.isArray(updated[fileField]) ? updated[fileField] : [];
      added = updatedFiles.filter((file) => !currentFiles.includes(file));
      if (added.length !== newItems.length) {
        throw new Error("La subida de archivos no se completó. Vuelve a intentarlo.");
      }
    }

    let nextAdded = 0;
    const meta = pending.map((item) => {
      if (item.file) {
        const file = added[nextAdded];
        nextAdded += 1;
        return {
          file,
          type: item.type || "image",
          caption: item.caption || "",
          legacy_path: "",
          external_url: "",
        };
      }
      if (item.path) {
        return {
          file: item.path,
          type: item.type || "image",
          caption: item.caption || "",
          legacy_path: item.legacy_path || "",
          external_url: "",
        };
      }
      return {
        file: "",
        type: item.type || "image",
        caption: item.caption || "",
        legacy_path: "",
        external_url: item.external_url || item.url || "",
      };
    });

    const payload = { [metaField]: meta };
    if (removed.length) payload[`${fileField}-`] = removed;
    return pb.collection(collection).update(record.id, payload);
  }

  return {
    currentUser() {
      return pb.authStore.record || null;
    },

    session: refreshSession,
    initialSession,

    async signIn(email, password) {
      try {
        const { record } = await pb.collection("users").authWithPassword(email, password);
        resetAuthCaches();
        return record;
      } catch (error) {
        throw asError(error);
      }
    },

    async requestPasswordReset(email) {
      try {
        await pb.collection("users").requestPasswordReset(email);
      } catch (error) {
        throw asError(error);
      }
    },

    // Confirming a reset does not authenticate in PocketBase; the UI sends
    // the user back to the gate to sign in with the new password.
    async confirmPasswordReset(token, password) {
      try {
        await pb.collection("users").confirmPasswordReset(token, password, password);
        pb.authStore.clear();
        resetAuthCaches();
      } catch (error) {
        throw asError(error);
      }
    },

    listPosts,

    async yearbook(preview = false) {
      const userId = pb.authStore.record?.id;
      const personKey = pb.authStore.record?.person_key;
      if (!userId || !pb.authStore.isValid || !(personKey === "fiona" || (preview && personKey === "andy")))
        throw new Error("Sesión caducada");
      const [posts, token, visits, likes, wishlist] = await Promise.all([
        pb.collection("posts").getFullList({
          filter:
            'status = "published" && created >= "2025-12-31 23:00:00.000Z" && created < "2026-12-31 23:00:00.000Z"',
          expand: "owner",
          fields:
            "collectionId,collectionName,id,title,body,status,created,media,media_files,owner,expand.owner.person_key",
          sort: "created,id",
        }),
        fileToken(),
        pb
          .collection("restaurants")
          .getFullList({ fields: "id,name,visit_date,created,score", sort: "-score,-visit_date" })
          .catch(() => []),
        pb
          .collection("likes")
          .getFullList({
            fields: "id,title,created,expand.person.person_key",
            expand: "person",
            sort: "created",
          })
          .catch(() => []),
        pb
          .collection("restaurant_wishlist")
          .getFullList({ fields: "id,name,place,note,created", sort: "created" })
          .catch(() => []),
      ]);
      if (!pb.authStore.isValid || pb.authStore.record?.id !== userId) throw new Error("Sesión caducada");
      const variants = new Map();
      if (token)
        for (const record of posts) {
          for (const file of record.media_files || []) {
            const match = wrappedVariant.exec(file);
            if (!match) continue;
            const [, id, kind, format] = match;
            const key = id + ":" + kind;
            if (!variants.has(key)) variants.set(key, {});
            variants.get(key)[format] = pb.files.getURL(record, file, { token });
          }
        }
      return {
        posts: posts
          .filter((p) => p.status === "published")
          .map((p) => {
            const post = mapPost(pb, p, token);
            post.author = p.expand?.owner?.person_key || "";
            post.tiktokSources = variants.get(p.id + ":tik");
            for (const media of post.media) {
              if (media.type === "video" && /\.mov$/i.test(media.path))
                media.sources = variants.get(p.id + ":mov");
              if (media.type === "video" && /\.mp4$/i.test(media.path) && variants.has(p.id + ":mp4"))
                media.sources = { mp4: media.url, ...variants.get(p.id + ":mp4") };
            }
            post.media = post.media.filter(
              (m) => m.url && ((m.path && m.url !== m.external_url) || m.type === "video"),
            );
            return post;
          }),
        visits,
        likes,
        wishlist,
      };
    },

    async getPost(id) {
      try {
        const [record, token] = await Promise.all([pb.collection("posts").getOne(id), fileToken()]);
        return mapPost(pb, record, token);
      } catch (error) {
        throw asError(error);
      }
    },

    async savePost({ id, title, body, status, pendingMedia }) {
      try {
        const scalar = { title, body, status };
        const record = id
          ? await pb.collection("posts").update(id, scalar)
          : await pb.collection("posts").create({ ...scalar, owner: pb.authStore.record?.id, media: [] });
        const saved = await syncMedia("posts", record, "media_files", "media", pendingMedia);
        return mapPost(pb, saved, await fileToken());
      } catch (error) {
        throw asError(error);
      }
    },

    async publishPost(id) {
      try {
        await pb.collection("posts").update(id, { status: "published" });
      } catch (error) {
        throw asError(error);
      }
    },

    async deletePost(id) {
      try {
        await pb.collection("posts").delete(id);
      } catch (error) {
        throw asError(error);
      }
    },

    async listLikes(personKey) {
      try {
        const [records, token] = await Promise.all([
          pb.collection("likes").getFullList({
            filter: pb.filter("person.person_key = {:person}", { person: personKey }),
            sort: "-created",
            expand: "person",
          }),
          fileToken(),
        ]);
        return records.map((record) => mapLike(pb, record, token));
      } catch (error) {
        throw asError(error);
      }
    },

    async saveLike({ id, title, description, personKey, imageFile, keepImage, externalUrl }) {
      try {
        const payload = { title, description, person: await personId(personKey) };
        if (imageFile) {
          payload.image = imageFile;
          payload.external_image_url = "";
          payload.legacy_image_path = "";
        } else if (!keepImage) {
          payload.image = null;
          payload.external_image_url = externalUrl || "";
          if (!externalUrl) payload.legacy_image_path = "";
        }
        const record = id
          ? await pb.collection("likes").update(id, payload, { expand: "person" })
          : await pb.collection("likes").create(payload, { expand: "person" });
        return mapLike(pb, record, await fileToken());
      } catch (error) {
        throw asError(error);
      }
    },

    async deleteLike(id) {
      try {
        await pb.collection("likes").delete(id);
      } catch (error) {
        throw asError(error);
      }
    },

    async countRestaurants() {
      try {
        const result = await pb.collection("restaurants").getList(1, 1, { fields: "id" });
        return Number.isInteger(result.totalItems) ? result.totalItems : null;
      } catch (error) {
        throw asError(error);
      }
    },

    async listRestaurantWishlist() {
      try {
        const items = await pb.collection("restaurant_wishlist").getFullList({
          sort: "-created",
          expand: "owner",
          fields: "id,name,place,note,owner,created,expand.owner.person_key",
        });
        return items.map((item) => ({
          id: item.id,
          name: item.name,
          place: item.place || "",
          note: item.note || "",
          owner: item.owner,
          person: item.expand?.owner?.person_key || "",
        }));
      } catch (error) {
        throw asError(error);
      }
    },

    async addRestaurantWish({ name, place, note }) {
      try {
        const owner = pb.authStore.record?.id;
        if (!owner) throw new Error("Inicia sesión.");
        return await pb.collection("restaurant_wishlist").create({
          name: name.trim(),
          place: place.trim(),
          note: note.trim(),
          owner,
        });
      } catch (error) {
        throw asError(error);
      }
    },

    async removeRestaurantWish(id) {
      try {
        await pb.collection("restaurant_wishlist").delete(id);
      } catch (error) {
        throw asError(error);
      }
    },

    async listRestaurants() {
      try {
        const [records, token] = await Promise.all([
          pb.collection("restaurants").getFullList({ sort: "-visit_date,-created" }),
          fileToken(),
        ]);
        return sortRestaurants(records.map((record) => mapRestaurant(pb, record, token)));
      } catch (error) {
        throw asError(error);
      }
    },

    async getRestaurant(id) {
      try {
        const [record, token] = await Promise.all([pb.collection("restaurants").getOne(id), fileToken()]);
        return mapRestaurant(pb, record, token);
      } catch (error) {
        throw asError(error);
      }
    },

    async saveRestaurant({ id, name, place, description, score, visitDate, pendingPhotos }) {
      try {
        const scalar = {
          name,
          place: place || "",
          description,
          score: Number(score || 0),
          visit_date: visitDateToPocketBase(visitDate),
        };
        const record = id
          ? await pb.collection("restaurants").update(id, scalar)
          : await pb.collection("restaurants").create({ ...scalar, photos: [] });
        const saved = await syncMedia("restaurants", record, "photo_files", "photos", pendingPhotos);
        return mapRestaurant(pb, saved, await fileToken());
      } catch (error) {
        throw asError(error);
      }
    },

    async deleteRestaurant(id) {
      try {
        await pb.collection("restaurants").delete(id);
      } catch (error) {
        throw asError(error);
      }
    },
  };
}

const pocketBase = new PocketBase(POCKETBASE_URL);
// The app fires several independent loads at once; the SDK's duplicate
// request auto-cancellation would only turn slow loads into spurious errors.
pocketBase.autoCancellation(false);

export const backend = createBackend(pocketBase);
