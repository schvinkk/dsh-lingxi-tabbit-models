/** Credential-record storage for the account-backed upstreams. */

import type { ProviderRoute, StoredAccount } from './types.ts'

/** Credential owner segment: every record this plugin writes lives under it. */
export const OWNER = 'dsh-lingxi-tabbit-models'

/**
 * Build the `<owner>/<id>` record key used by the credential store.
 * @param id - the record id, one provider route.
 * @returns the record key.
 */
export function recordKey(id: string): string {
  return `${OWNER}/${id}`
}

/** The credential-service surface this plugin needs. */
export interface CredentialsLike {
  /** Read one stored record. */
  readRecord(key: string): Promise<{ key: string; kind?: string; payload?: unknown } | undefined>
  /** Mutate one stored record exclusively. */
  modifyRecord(key: string, mutate: (current: unknown) => Promise<unknown>): Promise<void>
  /** Remove one stored record. */
  deleteRecord(key: string): Promise<void>
}

/** Reads and writes one account record per provider route. */
export class AccountStore {
  readonly #credentials: CredentialsLike

  /**
   * @param credentials - the credential service from the plugin context.
   */
  constructor(credentials: CredentialsLike) {
    this.#credentials = credentials
  }

  /**
   * Read the stored account of one route.
   * @param id - the provider route.
   * @returns the stored account, when one exists.
   */
  async read(id: ProviderRoute): Promise<StoredAccount | undefined> {
    const record = await this.#credentials.readRecord(recordKey(id))
    const payload = record?.payload
    if (!payload || typeof payload !== 'object') return undefined
    return payload as StoredAccount
  }

  /**
   * Store the account of one route, replacing any previous value.
   * @param id - the provider route.
   * @param account - the account payload to persist.
   */
  async write(id: ProviderRoute, account: StoredAccount): Promise<void> {
    await this.#credentials.modifyRecord(recordKey(id), async () => ({
      kind: 'grant',
      payload: account,
    }))
  }

  /**
   * Remove the stored account of one route.
   * @param id - the provider route.
   */
  async remove(id: ProviderRoute): Promise<void> {
    await this.#credentials.deleteRecord(recordKey(id))
  }
}
