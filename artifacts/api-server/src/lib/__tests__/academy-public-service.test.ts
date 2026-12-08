import { describe, expect, it } from "vitest";
import {
  deriveCategoriesFromLessons,
  sanitizeAcademyThumbnailUrl,
  sanitizeAcademyVideoId,
  sanitizeAcademyYoutubeUrl,
  youtubeThumbnailUrl,
} from "../academy-lesson-helpers.js";

describe("deriveCategoriesFromLessons", () => {
  it("returns empty list when no lessons have categories", () => {
    expect(
      deriveCategoriesFromLessons([
        { categoryId: null, categoryName: null, categorySlug: null, displayOrder: 0 },
      ]),
    ).toEqual([]);
  });

  it("includes only categories that appear on published lessons", () => {
    expect(
      deriveCategoriesFromLessons([
        { categoryId: null, categoryName: null, categorySlug: null, displayOrder: 0 },
        {
          categoryId: 1,
          categoryName: "Setup",
          categorySlug: "setup",
          displayOrder: 0,
        },
      ]),
    ).toEqual([
      {
        id: 1,
        name: "Setup",
        slug: "setup",
        displayOrder: 0,
        lessonCount: 1,
      },
    ]);
  });

  it("aggregates lesson counts and uses lowest displayOrder per category", () => {
    const categories = deriveCategoriesFromLessons([
      {
        categoryId: 2,
        categoryName: "Getting Started",
        categorySlug: "getting-started",
        displayOrder: 5,
      },
      {
        categoryId: 2,
        categoryName: "Getting Started",
        categorySlug: "getting-started",
        displayOrder: 2,
      },
      {
        categoryId: 3,
        categoryName: "Auction Day",
        categorySlug: "auction-day",
        displayOrder: 1,
      },
    ]);

    expect(categories).toEqual([
      {
        id: 3,
        name: "Auction Day",
        slug: "auction-day",
        displayOrder: 1,
        lessonCount: 1,
      },
      {
        id: 2,
        name: "Getting Started",
        slug: "getting-started",
        displayOrder: 2,
        lessonCount: 2,
      },
    ]);
  });

  it("ignores lessons missing category metadata", () => {
    expect(
      deriveCategoriesFromLessons([
        { categoryId: 1, categoryName: "Solo", categorySlug: null, displayOrder: 0 },
      ]),
    ).toEqual([]);
  });
});

describe("placeholder video suppression", () => {
  it("suppresses known placeholder video IDs and URLs (dQw4w9WgXcQ)", () => {
    expect(sanitizeAcademyVideoId("dQw4w9WgXcQ")).toBeNull();
    expect(sanitizeAcademyVideoId(" dqw4w9wgxcq ")).toBeNull();
    expect(sanitizeAcademyVideoId("realVid1234")).toBe("realVid1234");

    expect(sanitizeAcademyYoutubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(sanitizeAcademyYoutubeUrl("https://www.youtube.com/watch?v=realVid1234")).toBe(
      "https://www.youtube.com/watch?v=realVid1234",
    );

    expect(sanitizeAcademyThumbnailUrl("https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg")).toBeNull();
    expect(youtubeThumbnailUrl("dQw4w9WgXcQ")).toBeNull();
    expect(youtubeThumbnailUrl("realVid1234")).toBe("https://img.youtube.com/vi/realVid1234/maxresdefault.jpg");
  });
});
