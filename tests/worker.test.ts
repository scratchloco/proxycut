// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { handleRequest } from "../worker/handler";

const ask = (path: string, init?: RequestInit): Request => new Request(`https://proxymoxy.test${path}`, init);

describe("deck helper", () => {
  it("fetches a deck by number", async () => {
    const fetchDeck = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ name: "Deck" })));
    const response = await handleRequest(ask("/api/archidekt/decks/42"), fetchDeck);
    expect(await response.json()).toEqual({ name: "Deck" });
    expect(fetchDeck.mock.calls[0]?.[0]).toBe("https://archidekt.com/api/decks/42/");
  });

  it("refuses anything else without contacting Archidekt", async () => {
    const fetchDeck = vi.fn<typeof fetch>();
    const status = async (request: Request): Promise<number> => (await handleRequest(request, fetchDeck)).status;
    expect(await status(ask("/api/archidekt/decks/../users"))).toBe(404);
    expect(await status(ask("/api/archidekt/decks/42", { method: "POST" }))).toBe(405);
    expect(await status(ask("/api/archidekt/decks/42", { headers: { "sec-fetch-site": "cross-site" } }))).toBe(403);
    expect(fetchDeck).not.toHaveBeenCalled();
  });

  const PICTURE = "ab/ab000000-0000-4000-8000-000000000000.png";
  const picture = (headers: HeadersInit) => () => Promise.resolve(new Response("pixels", { headers }));

  it("passes on a custom card's picture", async () => {
    const fetchPicture = vi.fn<typeof fetch>(picture({ "content-type": "image/png", "content-length": "6" }));
    const response = await handleRequest(ask(`/api/archidekt/pictures/${PICTURE}`), fetchPicture);
    expect(await response.text()).toBe("pixels");
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(fetchPicture.mock.calls[0]?.[0]).toBe(`https://storage.googleapis.com/topdekt-user/images/uploads/${PICTURE}`);
  });

  it("passes on nothing but pictures of a sensible size", async () => {
    const answer = async (path: string, fetchPicture: typeof fetch): Promise<number> =>
      (await handleRequest(ask(`/api/archidekt/pictures/${path}`), fetchPicture)).status;
    expect(await answer(PICTURE, picture({ "content-type": "image/svg+xml", "content-length": "6" }))).toBe(502);
    expect(await answer(PICTURE, picture({ "content-type": "image/png", "content-length": "99000000" }))).toBe(502);
    expect(await answer(PICTURE, picture({ "content-type": "image/png" }))).toBe(502);
    const never = vi.fn<typeof fetch>();
    expect(await answer("ab/../../secret.png", never)).toBe(404);
    expect(await answer(PICTURE.replace("png", "svg"), never)).toBe(404);
    expect(never).not.toHaveBeenCalled();
  });

  it.each([
    [() => Promise.resolve(new Response("", { status: 404 })), 404, /not private/],
    [() => Promise.resolve(new Response("", { status: 500 })), 502, /500/],
    [() => Promise.resolve(new Response("<html>")), 502, /not a deck/],
    [() => Promise.reject(new Error("offline")), 502, /did not answer/],
  ])("explains a failure", async (fetchDeck, status, message) => {
    const response = await handleRequest(ask("/api/archidekt/decks/42"), fetchDeck);
    expect(response.status).toBe(status);
    expect(((await response.json()) as { error: string }).error).toMatch(message);
  });
});
