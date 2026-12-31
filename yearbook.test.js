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
    body: "Te quiero jajaja spotify",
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
  expect(stories.find((s) => s.k === "mood").rows.length).toBe(2);
  for (const k of ["song", "photo", "video"]) expect(stories.find((s) => s.k === k).items.length).toBe(1);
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
  expect(find("laugh").title).toBe("JAJAJAJAJAJA");
  expect(find("laugh").postId).toBe("p1");
  expect(find("note").title).toBe("“Hoy estoy muy feliz de estar aquí.”");
  expect(find("mood").rows).toEqual([["te quiero", 2]]);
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
  expect(slide.title).toBe("yo, Andy");
  expect(slide.copy).toBe("contado por la A final: con A, Andy; sin A, Fio");
});
