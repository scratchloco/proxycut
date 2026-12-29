/**
 * The deck helper. Archidekt does not let other websites read its decks from a browser, so the page
 * asks this helper instead. It only fetches decks by number and never follows an address from the page.
 */
const DECK_PATH = /^\/api\/archidekt\/decks\/(\d{1,12})$/;
const MAX_BYTES = 5_000_000;
const TIMEOUT_MS = 15_000;

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

const failure = (status: number, message: string): Response => json({ error: message }, status);

export async function handleRequest(
  request: Request,
  fetchDeck: typeof fetch = (input, init) => fetch(input, init),
): Promise<Response> {
  const match = DECK_PATH.exec(new URL(request.url).pathname);
  if (!match) return failure(404, "There is nothing at this address.");
  if (request.method !== "GET") return failure(405, "Only GET is supported.");
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return failure(403, "This helper only serves ProxyMoxy.");
  }

  let upstream: Response;
  try {
    upstream = await fetchDeck(`https://archidekt.com/api/decks/${match[1]}/`, {
      headers: { accept: "application/json", "user-agent": "ProxyMoxy/0.1" },
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return failure(502, "Archidekt did not answer. Try again in a minute, or paste the decklist instead.");
  }

  if ([400, 401, 403, 404].includes(upstream.status)) {
    return failure(404, "Archidekt could not find that deck. Check the link, and that the deck is not private.");
  }
  if (!upstream.ok) {
    return failure(502, `Archidekt answered with an error (${upstream.status}). Try again, or paste the decklist instead.`);
  }

  const text = await upstream.text();
  if (text.length > MAX_BYTES) return failure(502, "That deck is too large to load.");
  try {
    return json(JSON.parse(text), 200);
  } catch {
    return failure(502, "Archidekt sent something that is not a deck. Paste the decklist instead.");
  }
}
