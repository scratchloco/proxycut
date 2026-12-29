import { SavedDataError } from "../core/savedDeck";
import { ChangedElsewhereError } from "./tables";

/** Talks to the account helper. */

export const ACCOUNT = "/api/account";
/** Says what kind of picture is sent. It is never the content type, so a picture cannot open as a page. */
export const PICTURE_TYPE = "x-picture-type";

export const LOGGED_OUT = "You are logged out, so your latest changes are not saved. Log in again, then come back to this tab.";
const UNREACHABLE =
  "ProxyMoxy cannot reach your account, so your latest changes may not be saved. Check your connection, and keep this tab open.";
const TIMEOUT_MS = 20_000;
/** A picture can be 20 MB, and a phone can be slow. */
const PICTURE_TIMEOUT_MS = 180_000;

export function send(path: string, init: RequestInit = {}, timeout = TIMEOUT_MS): Promise<Response> {
  return fetch(`${ACCOUNT}/${path}`, {
    ...init,
    // Without this, an expired login answers with another website's login page.
    headers: { "x-requested-with": "XMLHttpRequest", "content-type": "application/json", ...(init.headers as Record<string, string>) },
    redirect: "manual",
    signal: AbortSignal.timeout(timeout),
  });
}

export const isLoggedOut = (response: Response): boolean => response.type === "opaqueredirect" || response.status === 401;

function unreachable(problem: unknown): never {
  console.error(problem);
  throw new SavedDataError(UNREACHABLE);
}

/** Null when nothing is saved there. */
async function answerOf(path: string, init?: RequestInit, timeout?: number): Promise<Response | null> {
  const response = await send(path, init, timeout).catch(unreachable);
  if (isLoggedOut(response)) throw new SavedDataError(LOGGED_OUT);
  if (response.status === 204) return null;
  if (response.status === 409) throw new ChangedElsewhereError();
  if (response.ok) return response;
  const answer: unknown = await response.json().catch(() => null);
  const isRefused = [400, 507].includes(response.status) && typeof answer === "object" && answer !== null && "error" in answer;
  throw new SavedDataError(isRefused ? String(answer.error) : UNREACHABLE);
}

export async function ask(path: string, init?: RequestInit): Promise<unknown> {
  const response = await answerOf(path, init);
  if (!response) return undefined;
  const answer: unknown = await response.json().catch(() => null);
  if (answer === null) throw new SavedDataError(UNREACHABLE);
  return answer;
}

export const put = (value: unknown): RequestInit => ({ method: "PUT", body: JSON.stringify(value) });
export const REMOVE: RequestInit = { method: "DELETE" };

export async function sendPicture(hash: string, picture: Blob): Promise<void> {
  const headers = { "content-type": "application/octet-stream", [PICTURE_TYPE]: picture.type };
  await answerOf(`pictures/${hash}`, { method: "PUT", body: await picture.arrayBuffer(), headers }, PICTURE_TIMEOUT_MS);
}

export async function getPicture(hash: string): Promise<{ type: string; bytes: ArrayBuffer } | undefined> {
  const response = await answerOf(`pictures/${hash}`, {}, PICTURE_TIMEOUT_MS);
  if (!response) return undefined;
  return { type: response.headers.get(PICTURE_TYPE) ?? "", bytes: await response.arrayBuffer().catch(unreachable) };
}
