/**
 * Passkey unlock prototype.
 *
 * Key hierarchy:
 *   vault payload  --age-->  hybrid ML-KEM-768 + X25519 recipient (post-quantum)
 *   hybrid identity (secret key) --age--> one wrapped copy per passkey (WebAuthn PRF)
 *
 * Writing to the vault only needs the public recipient, so no unlock prompt is
 * required to add entries. Reading needs one passkey assertion to unwrap the
 * identity, which then stays in memory until the vault is locked.
 */
import {
  Decrypter,
  Encrypter,
  armor,
  generateHybridIdentity,
  identityToRecipient,
  webauthn,
} from "age-encryption";

export const STORE_KEY = "offlinepass.passkeyLab.v1";
const STORE_VERSION = 1;

export interface PasskeyUnlocker {
  /** Display name chosen at enrollment. */
  name: string;
  /** AGE-PLUGIN-FIDO2PRF-1... string: credential ID, RP ID, transports. Not secret. */
  credential: string;
  /** Armored age file holding the hybrid identity, wrapped with this passkey's PRF output. */
  wrappedIdentity: string;
  createdAt: string;
}

export interface LabStore {
  version: number;
  /** age1pq1... public key; anyone holding it can add to the vault. */
  recipient: string;
  unlockers: PasskeyUnlocker[];
  /** Armored age file encrypted to `recipient`. */
  vault: string;
}

export interface VaultPayload {
  entries: { site: string; username: string; password: string }[];
}

export const isPrfLikelySupported = (): boolean =>
  typeof window !== "undefined" &&
  window.isSecureContext &&
  typeof window.PublicKeyCredential !== "undefined";

export const loadStore = (): LabStore | null => {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(STORE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as LabStore;
    return parsed.version === STORE_VERSION ? parsed : null;
  } catch {
    return null;
  }
};

export const saveStore = (store: LabStore): void => {
  window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
};

export const clearStore = (): void => {
  window.localStorage.removeItem(STORE_KEY);
};

const encryptTo = async (
  recipient: string | webauthn.WebAuthnRecipient,
  plaintext: string
): Promise<string> => {
  const e = new Encrypter();
  e.addRecipient(recipient);
  return armor.encode(await e.encrypt(plaintext));
};

const wrapIdentityWithPasskey = (credential: string, identity: string) =>
  encryptTo(new webauthn.WebAuthnRecipient({ identity: credential }), identity);

/**
 * Creates a PRF-capable passkey. Triggers one platform prompt.
 * `rpId` defaults to the current origin's hostname.
 */
export const createPasskey = (keyName: string, rpId?: string) =>
  webauthn.createCredential({ keyName, rpId });

/**
 * First-time setup: new hybrid identity, wrapped with an existing passkey
 * credential (one more prompt), plus an empty vault.
 * Returns the store and the unlocked identity.
 */
export const initVault = async (
  name: string,
  credential: string
): Promise<{ store: LabStore; identity: string }> => {
  const identity = await generateHybridIdentity();
  const recipient = await identityToRecipient(identity);
  const wrappedIdentity = await wrapIdentityWithPasskey(credential, identity);
  const empty: VaultPayload = { entries: [] };
  const store: LabStore = {
    version: STORE_VERSION,
    recipient,
    unlockers: [
      { name, credential, wrappedIdentity, createdAt: new Date().toISOString() },
    ],
    vault: await encryptTo(recipient, JSON.stringify(empty)),
  };
  return { store, identity };
};

/** Enrolls an additional passkey. Requires the vault to be unlocked. */
export const addUnlocker = async (
  store: LabStore,
  identity: string,
  name: string,
  credential: string
): Promise<LabStore> => {
  const wrappedIdentity = await wrapIdentityWithPasskey(credential, identity);
  return {
    ...store,
    unlockers: [
      ...store.unlockers,
      { name, credential, wrappedIdentity, createdAt: new Date().toISOString() },
    ],
  };
};

export const removeUnlocker = (store: LabStore, credential: string): LabStore => {
  if (store.unlockers.length <= 1) {
    throw new Error("Cannot remove the last passkey: the vault would be unrecoverable.");
  }
  return {
    ...store,
    unlockers: store.unlockers.filter((u) => u.credential !== credential),
  };
};

/** Unwraps the hybrid identity with one passkey. Triggers one platform prompt. */
export const unlockWithPasskey = async (unlocker: PasskeyUnlocker): Promise<string> => {
  const d = new Decrypter();
  d.addIdentity(new webauthn.WebAuthnIdentity({ identity: unlocker.credential }));
  const identity = await d.decrypt(armor.decode(unlocker.wrappedIdentity), "text");
  if (!identity.startsWith("AGE-SECRET-KEY-PQ-1")) {
    throw new Error("Unwrapped key is not a hybrid identity.");
  }
  return identity;
};

export const readVault = async (store: LabStore, identity: string): Promise<VaultPayload> => {
  const d = new Decrypter();
  d.addIdentity(identity);
  return JSON.parse(await d.decrypt(armor.decode(store.vault), "text")) as VaultPayload;
};

/** Re-encrypts the vault to the public recipient. Needs no passkey prompt. */
export const writeVault = async (store: LabStore, payload: VaultPayload): Promise<LabStore> => ({
  ...store,
  vault: await encryptTo(store.recipient, JSON.stringify(payload)),
});
