import { handleAccount, handleStore, isAccountPath, type AccountSettings, type AccountStorage } from "./account";
import { handleRequest } from "./handler";

/** One of these exists for each person with an account, and nobody else's decks are in it. */
export class Account {
  private readonly storage: AccountStorage;

  constructor(state: { storage: AccountStorage }) {
    this.storage = state.storage;
  }

  fetch(request: Request): Promise<Response> {
    return handleStore(request, this.storage);
  }
}

interface Context {
  exports: { Account: { getByName(name: string): { fetch(request: Request): Promise<Response> } } };
}

export default {
  fetch: (request: Request, env: AccountSettings, context: Context): Promise<Response> =>
    isAccountPath(request)
      ? handleAccount(request, env, (email) => context.exports.Account.getByName(email))
      : handleRequest(request),
};
