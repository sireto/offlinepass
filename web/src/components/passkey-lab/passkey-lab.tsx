import { useState } from "react";
import {
  LabStore,
  VaultPayload,
  addUnlocker,
  clearStore,
  createPasskey,
  initVault,
  isPrfLikelySupported,
  loadStore,
  readVault,
  removeUnlocker,
  saveStore,
  unlockWithPasskey,
  writeVault,
} from "@app/lib/vault/passkeyVault";

const describeError = (err: unknown): string => {
  if (err instanceof DOMException) return `${err.name}: ${err.message}`;
  if (err instanceof Error) return err.message;
  return String(err);
};

/** Runs `fn` and returns its duration in ms. Kept outside the component: event-time only. */
const timed = async (fn: () => Promise<void>): Promise<number> => {
  const started = performance.now();
  await fn();
  return Math.round(performance.now() - started);
};

export default function PasskeyLab() {
  // Rendered client-only (see the page), so localStorage is available here.
  const [store, setStore] = useState<LabStore | null>(() => loadStore());
  const [identity, setIdentity] = useState<string | null>(null);
  const [payload, setPayload] = useState<VaultPayload | null>(null);
  const [keyName, setKeyName] = useState("OfflinePass vault");
  const [entry, setEntry] = useState({ site: "", username: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  const note = (msg: string) =>
    setLog((l) => [`${new Date().toLocaleTimeString()}  ${msg}`, ...l].slice(0, 50));

  const persist = (next: LabStore) => {
    saveStore(next);
    setStore(next);
  };

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(true);
    try {
      const ms = await timed(fn);
      note(`OK   ${label} (${ms} ms)`);
    } catch (err) {
      note(`FAIL ${label}: ${describeError(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const onSetup = () =>
    run("create passkey + init vault", async () => {
      const credential = await createPasskey(keyName);
      const { store: created, identity: id } = await initVault(keyName, credential);
      persist(created);
      setIdentity(id);
      setPayload({ entries: [] });
    });

  const onAddPasskey = () =>
    run("enroll additional passkey", async () => {
      if (!store || !identity) throw new Error("Unlock first.");
      const credential = await createPasskey(keyName);
      persist(await addUnlocker(store, identity, keyName, credential));
    });

  const onUnlock = (index: number) =>
    run(`unlock with "${store?.unlockers[index]?.name}"`, async () => {
      if (!store) throw new Error("No vault.");
      const id = await unlockWithPasskey(store.unlockers[index]);
      setIdentity(id);
      setPayload(await readVault(store, id));
    });

  const onLock = () => {
    setIdentity(null);
    setPayload(null);
    note("locked (identity dropped from memory)");
  };

  const onAddEntry = () =>
    run("add entry (no prompt: public recipient only)", async () => {
      if (!store) throw new Error("No vault.");
      // Appending without unlock is possible in principle, but the prototype
      // re-encrypts the whole payload, so it needs the current entries.
      if (!payload) throw new Error("Unlock first to load current entries.");
      const next = { entries: [...payload.entries, entry] };
      persist(await writeVault(store, next));
      setPayload(next);
      setEntry({ site: "", username: "", password: "" });
    });

  const onRemove = (credential: string) =>
    run("remove passkey", async () => {
      if (!store) throw new Error("No vault.");
      persist(removeUnlocker(store, credential));
    });

  const onReset = () => {
    clearStore();
    setStore(null);
    onLock();
    note("reset: lab store deleted");
  };

  const button =
    "rounded bg-blue-600 px-3 py-1.5 text-sm text-white disabled:opacity-40";
  const input = "rounded border px-2 py-1 text-sm text-black";

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-6 text-sm">
      <h1 className="text-xl font-semibold">Passkey unlock prototype</h1>
      <p>
        Origin: <code data-testid="origin">{typeof window !== "undefined" ? window.origin : ""}</code>{" "}
        · WebAuthn available: <b data-testid="webauthn">{String(isPrfLikelySupported())}</b>{" "}
        · State: <b data-testid="state">{!store ? "no vault" : identity ? "unlocked" : "locked"}</b>
      </p>

      <label className="flex items-center gap-2">
        Passkey name
        <input className={input} value={keyName} onChange={(e) => setKeyName(e.target.value)} />
      </label>

      {!store && (
        <button data-testid="setup" className={button} disabled={busy} onClick={onSetup}>
          Create passkey and new vault
        </button>
      )}

      {store && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Passkeys ({store.unlockers.length})</h2>
          {store.unlockers.map((u, i) => (
            <div key={u.credential} className="flex items-center gap-2">
              <span className="flex-1 truncate">
                {u.name} <span className="opacity-60">· {u.credential.slice(0, 32)}…</span>
              </span>
              <button data-testid={`unlock-${i}`} className={button} disabled={busy} onClick={() => onUnlock(i)}>
                Unlock
              </button>
              <button className={button} disabled={busy || store.unlockers.length <= 1} onClick={() => onRemove(u.credential)}>
                Remove
              </button>
            </div>
          ))}
          <div className="flex gap-2">
            <button data-testid="add-passkey" className={button} disabled={busy || !identity} onClick={onAddPasskey}>
              Enroll another passkey
            </button>
            <button data-testid="lock" className={button} disabled={!identity} onClick={onLock}>
              Lock
            </button>
            <button data-testid="reset" className={button} disabled={busy} onClick={onReset}>
              Reset lab
            </button>
          </div>
          <p className="break-all opacity-70">
            Recipient (post-quantum hybrid): <code data-testid="recipient">{store.recipient.slice(0, 40)}…</code>
          </p>
        </section>
      )}

      {payload && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Vault entries</h2>
          <ul data-testid="entries">
            {payload.entries.map((e, i) => (
              <li key={i}>
                {e.site} · {e.username} · {"•".repeat(8)}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <input className={input} placeholder="site" value={entry.site} onChange={(e) => setEntry({ ...entry, site: e.target.value })} />
            <input className={input} placeholder="username" value={entry.username} onChange={(e) => setEntry({ ...entry, username: e.target.value })} />
            <input className={input} type="password" placeholder="password" autoComplete="new-password" value={entry.password} onChange={(e) => setEntry({ ...entry, password: e.target.value })} />
            <button data-testid="add-entry" className={button} disabled={busy} onClick={onAddEntry}>
              Add
            </button>
          </div>
        </section>
      )}

      <section>
        <h2 className="font-semibold">Log</h2>
        <pre data-testid="log" className="whitespace-pre-wrap rounded bg-black/10 p-2 text-xs">
          {log.join("\n")}
        </pre>
      </section>
    </div>
  );
}
