import { expect, test } from "bun:test";
import { available, buildStories, canView } from "./yearbook.js";

test("Madrid midnight, including both days only", () => {
  for (const [date, expected] of [
    ["2026-12-31T22:59:59.999Z", false],
    ["2026-12-31T23:00:00Z", true],
    ["2027-01-02T22:59:59.999Z", true],
    ["2027-01-02T23:00:00Z", false],
  ])
    expect(available(Date.parse(date))).toBe(expected);
});
test("#wrapped-test previews for Andy only, never spoils Fiona early", () => {
  const before = Date.parse("2026-12-31T16:15:00Z");
  expect(canView("andy", before, "#wrapped-test")).toBe(true);
  expect(canView("andy", before, "")).toBe(false);
  expect(canView("fiona", before, "#wrapped-test")).toBe(false);
  expect(canView("fiona", Date.parse("2027-01-01T10:00:00Z"), "")).toBe(true);
  expect(canView("archive", before, "#wrapped-test")).toBe(false);
});
test("Shared journal, calendar boundaries and mixed media", () => {
  const post = {
    created_at: "2025-12-31 23:00:00.000Z",
    title: "Disco",
    body: "Te quiero jajaja escuchando contigo de pablopablo",
    status: "published",
    media: [
      { type: "image", url: "one" },
      { type: "video", url: "two" },
    ],
  };
  const stories = buildStories(
    {
      posts: [
        post,
        { ...post, title: "SECRET", status: "draft" },
        { ...post, created_at: "2026-12-31 23:00:00.000Z", title: "NEXT" },
      ],
      visits: [],
      likes: [],
    },
    (s) => s,
  );
  expect(JSON.stringify(stories)).not.toMatch(/SECRET|NEXT/);
  expect(stories[0].title).toBe("1");
  expect(stories.find((s) => s.k === "chart").series[0]).toBe(1);
  expect(stories.find((s) => s.k === "mood").tag).toBe("palabras que más hemos usado");
  for (const k of ["photo", "video"]) expect(stories.find((s) => s.k === k).items.length).toBe(1);
  const song = stories.find((s) => s.k === "song");
  expect(song.items).toBeUndefined();
  expect(song.rows).toEqual([["contigo · pablopablo", "1 enero"]]);
});

test("Quotes and laughter come verbatim from shared entries, with links back", () => {
  const posts = [
    "Hola buenas! Qué tal?",
    "Hoy estoy muy feliz de estar aquí. JAJAJAJAJAJA te quiero te quiero",
    "te quiero",
  ].map((body, i) => ({ id: "p" + i, title: "t" + i, body, status: "published", created_at: "2026-02-13" }));
  const stories = buildStories({ posts, visits: [], likes: [] }, (s) => s);
  const find = (k) => stories.find((s) => s.k === k);
  expect(find("first").title).toBe("“Hola buenas!”");
  expect(find("first").tag).toBe("así empezó todo JJjJJjJJJ");
  expect(find("first").links).toEqual([{ postId: "p0", label: "leer tu primer post" }]);
  expect(find("laugh").title).toBe("JAJAJAJAJAJA");
  expect(find("laugh").postId).toBe("p1");
  expect(find("cry").title).toBe("innumerables");
  const moodRows = find("mood").rows;
  expect(moodRows[0]).toEqual(["quiero", 3]); // most used at the top, numbered 01
  expect(moodRows.map((r) => r[1])).toEqual(moodRows.map((r) => r[1]).sort((a, b) => b - a));
});
test("Count authors by final A: with A Andy, without A Fiona", () => {
  const posts = [
    { title: "sin firma", body: "hola", status: "published", created_at: "2026-11-04", media: [] },
    { title: "otra", body: "hola buenas", status: "published", created_at: "2026-11-04", media: [] },
    { title: "mía A", body: "uno dos tres", status: "published", created_at: "2026-11-04", media: [] },
    { title: "firmada", body: "te quiero A", status: "published", created_at: "2026-11-04", media: [] },
    { title: "borrador A", body: "no cuenta", status: "draft", created_at: "2026-11-04", media: [] },
  ];
  const slide = buildStories({ posts, visits: [], likes: [] }, (s) => s).find((s) => s.k === "authors");
  expect(slide.byline).toEqual([
    { name: "Fio", posts: 2, words: 3 },
    { name: "Andy", posts: 2, words: 6 },
  ]);
  expect(slide.title).toBe("yo, Andy 😏");
  expect(slide.copy).toContain("a veces a mi novia se le olvida firmar, así lo he tenido en cuenta, de nada");
  expect(slide.copy).toContain("los borradores no cuentan, a ver si los subimos");
  const first = buildStories(
    { posts: posts.map((post, i) => ({ ...post, id: "a" + i })), visits: [], likes: [] },
    (s) => s,
  ).find((s) => s.k === "first");
  expect(first.links).toEqual([
    { postId: "a0", label: "leer tu primer post" },
    { postId: "a2", label: "leer mi primer post" },
  ]);
});

test("Videos count stored, external poem and TikTok body links; photos start on photo 9 then 8 March", () => {
  const media = Array.from({ length: 10 }, (_, i) => ({ type: "image", url: "p" + (i + 1) }));
  const posts = [
    { id: "a", title: "fotos", body: "hola", status: "published", created_at: "2026-02-01", media },
    {
      id: "b",
      title: "marzo",
      body: "contigo de pablopablo",
      status: "published",
      created_at: "2026-03-08",
      media: [{ type: "image", url: "mar8" }],
    },
    {
      id: "c",
      title: "poema",
      body: "poema",
      status: "published",
      created_at: "2026-02-04",
      media: [{ type: "video", url: "https://example.com/poema.mp4" }],
    },
    {
      id: "d",
      title: "gusano",
      body: "mira https://vm.tiktok.com/ZGdVfDvQc/ esto",
      status: "published",
      created_at: "2026-12-30",
      media: [],
    },
  ];
  const stories = buildStories({ posts, visits: [], likes: [] }, (s) => s);
  const video = stories.find((s) => s.k === "video");
  expect(video.title).toBe("2 vídeos");
  expect(video.items.map((i) => i.url || i.tiktok)).toEqual([
    "https://example.com/poema.mp4",
    "https://vm.tiktok.com/ZGdVfDvQc/",
  ]);
  const photo = stories.find((s) => s.k === "photo");
  expect(photo.items.slice(0, 2).map((i) => i.url)).toEqual(["p9", "mar8"]);
  expect(photo.items.length).toBe(11);
});

import { typedRows, typedDuration } from "./yearbook.js";
test("Top words type letter by letter, every row gets its letters", () => {
  const rows = [
    ["quiero", 9],
    ["tucutú", 7],
    ["mucho", 5],
  ];
  // Nothing before the start delay.
  expect(typedRows(rows, 0).map((r) => r.text)).toEqual(["", "", ""]);
  // Bottom word (least used) types first; rows above still pending.
  const early = typedRows(rows, 450 + 160 * 2);
  expect(early[2].text).toBe("muc");
  expect(early[1]).toEqual({ text: "", started: false, done: false });
  expect(early[0]).toEqual({ text: "", started: false, done: false });
  // Then it climbs: middle word really types its letters, top still pending.
  const secondStart = 450 + 5 * 160 + 550;
  expect(typedRows(rows, secondStart).map((r) => r.text)).toEqual(["", "t", "mucho"]);
  expect(typedRows(rows, secondStart + 160 * 3)[1].text).toBe("tucu");
  expect(typedRows(rows, secondStart + 160 * 3)[2].done).toBe(true);
  // At the end every word is complete.
  const end = typedRows(rows, typedDuration(rows));
  expect(end.map((r) => r.text)).toEqual(["quiero", "tucutú", "mucho"]);
  expect(end.every((r) => r.done)).toBe(true);
});

test("YouTube and Spotify song links join the music slide", () => {
  const post = (created_at, body) => ({ created_at, title: "x", body, status: "published", media: [] });
  const stories = buildStories(
    {
      posts: [
        post("2026-03-08 10:00:00.000Z", "escuchando contigo de pablopablo"),
        post(
          "2026-03-15 10:00:00.000Z",
          'como dijo el chebru <a href="https://www.youtube.com/watch?v=-sgNoFqQRgo&amp;list=RD">pena</a>',
        ),
        post("2026-05-01 10:00:00.000Z", "https://open.spotify.com/track/abc123"),
      ],
      visits: [],
      likes: [],
    },
    (s) => s,
  );
  expect(stories.find((s) => s.k === "song").rows).toEqual([
    ["contigo · pablopablo", "8 marzo"],
    ["pena (no tengas) · cheb rubën ▶ youtube", "15 marzo"],
    ["una canción ♫ spotify", "1 mayo"],
  ]);
  expect(stories.find((s) => s.k === "photo")).toBeUndefined();
});

test("The diary keeps Wrapped after the Madrid reveal and only Andy can preview early", () => {
  const midnight = Date.parse("2027-01-01T00:00:00+01:00");
  for (const key of ["fiona", "andy"]) {
    expect(canView(key, midnight - 1, "")).toBe(false);
    expect(canView(key, midnight, "")).toBe(true);
    expect(canView(key, Date.parse("2028-01-01T00:00:00Z"), "")).toBe(true);
  }
  expect(canView("fiona", midnight - 1, "#wrapped-test")).toBe(false);
  expect(canView("andy", midnight - 1, "#wrapped-test")).toBe(true);
});

test("The portrait opens the reel even when earlier photos are added", () => {
  const media = ["a", "b", "reflection"].map((url) => ({ type: "image", url }));
  const post = {
    id: "fqu1or4n37rrfnz",
    created_at: "2026-02-21",
    title: "foto",
    body: "hola",
    status: "published",
    media,
  };
  const story = buildStories(
    { posts: [{ ...post, id: "other", media: media.slice(0, 2) }, post], visits: [], likes: [] },
    String,
  ).find((s) => s.k === "photo");
  expect(story.items[story.startIndex].url).toBe("reflection");
});

test("Two visits and the oyster wishlist invitation stay separate", () => {
  const date = "2026-05-11 00:00:00.000Z";
  const visits = [
    { name: "Uno", visit_date: date, score: 5 },
    { name: "Dos", visit_date: date, score: 4.5 },
  ];
  const posts = [
    { id: "one", status: "published", created_at: date, body: "hola", title: "hola", media: [] },
  ];
  const story = buildStories(
    { posts, visits, likes: [], wishlist: [{ name: "Ostras con limón" }] },
    String,
  ).find((s) => s.k === "food");
  expect(story.rows).toEqual([
    ["Uno", "5 / 5"],
    ["Dos", "4.5 / 5"],
  ]);
  expect(JSON.stringify(story)).not.toContain("Ostras con limón");
});

test("The gallery uses the lightweight portrait while the original stays on the post", () => {
  const media = ["a", "b", "full"].map((url) => ({ type: "image", url }));
  const posts = [
    {
      id: "fqu1or4n37rrfnz",
      status: "published",
      created_at: "2026-02-13",
      title: "foto",
      body: "hola",
      galleryCover: "small",
      media,
    },
  ];
  const reel = buildStories({ posts, visits: [], likes: [] }, String).find((s) => s.k === "photo");
  expect(reel.items[reel.startIndex]).toMatchObject({ url: "small", originalUrl: "full" });
  expect(media[2].url).toBe("full");
  expect(reel.items).toHaveLength(3);
});
