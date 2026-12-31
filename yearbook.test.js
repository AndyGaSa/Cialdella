import { expect, test } from "bun:test";
import { available, buildStories } from "./yearbook.js";

test("Madrid midnight, including both days only", () => {
  for (const [date, expected] of [
    ["2026-12-31T22:59:59.999Z", false],
    ["2026-12-31T23:00:00Z", true],
    ["2027-01-02T22:59:59.999Z", true],
    ["2027-01-02T23:00:00Z", false],
  ])
    expect(available(Date.parse(date))).toBe(expected);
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
  expect(stories[1].series[0]).toBe(1);
  expect(stories.find((s) => s.k === "mood").rows.length).toBe(2);
  for (const k of ["song", "photo", "video"]) expect(stories.find((s) => s.k === k).items.length).toBe(1);
});
