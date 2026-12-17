# Passkey unlock prototype

Status: prototype, not for release. Built only when `NEXT_PUBLIC_PASSKEY_LAB=1`.

## What it does

`src/lib/vault/passkeyVault.ts` (identical in `web/` and `chrome_extension/`) implements:

```
vault payload        --age-->  hybrid ML-KEM-768 + X25519 recipient (age1pq1…)
hybrid identity key  --age-->  one wrapped copy per passkey (WebAuthn PRF)
```

- **Writing** to the vault only needs the public recipient. No passkey prompt.
- **Unlocking** takes one passkey assertion, which unwraps the hybrid identity. The identity then stays in memory until the vault is locked.
- **Each passkey** is a separate unlocker, so it can be enrolled or removed without re-encrypting the vault. The last passkey can't be removed.
- **Cryptography** comes from `age-encryption@0.3.1` (typage), pinned exactly: `generateHybridIdentity` for the hybrid key, and `webauthn.WebAuthnRecipient`/`WebAuthnIdentity`, which derive a key with HKDF from the two PRF outputs.

## Running it

```sh
cd web && NEXT_PUBLIC_PASSKEY_LAB=1 yarn dev        # http://localhost:3000/passkey-lab
cd chrome_extension && NEXT_PUBLIC_PASSKEY_LAB=1 yarn export
# load out/ unpacked, open chrome-extension://<id>/passkey-lab.html
```

Without the flag, `@app/lab/passkey-lab` resolves to a stub (see `next.config.js`), so normal builds contain no age-encryption code.

## Findings (2026-12-17, Chrome 158, virtual CTAP2 authenticator with PRF)

| Check | Web (`http://localhost`) | Extension (`chrome-extension://`) |
|---|---|---|
| Create PRF passkey | pass | pass |
| Wrap and unwrap hybrid identity | pass | pass |
| Second passkey enrollment and unlock | pass | pass |
| Persisted vault after reload | pass | pass |
| Unlock refused when passkey is absent | pass | pass |
| No plaintext secret or identity in storage | pass | pass |

- **Extension relying party (RP) ID.** On extension pages, the RP ID is the extension ID. Passkeys made in an unpacked dev build won't work in the Web Store build unless both use the same `key` in `manifest.json`. Passkeys made on the web app won't work in the extension, and vice versa; enroll each one as a separate unlocker.
- **Prompt count.** A new vault takes two prompts: create the passkey, then wrap the identity key. Enrolling another passkey also takes two; unlocking takes one.
- **Choosing a passkey.** typage asks for one credential at a time, so the user picks which passkey to unlock with. To offer every enrolled passkey in a single prompt, call `navigator.credentials.get` directly with PRF `evalByCredential`.

## Not yet verified

- **Real authenticators.** Not yet tested with Touch ID, Windows Hello, Android/iCloud passkeys, or YubiKey (PRF requires recent platforms, e.g. macOS 15+ and Chrome 132+).
- **The extension popup.** The OS passkey dialog may take focus and close the popup, cancelling the request. If it does, the unlock prompt has to run in an extension tab or side panel.
- **Firefox.** WebAuthn on `moz-extension://` pages hasn't been tested.
- **Passphrase unlock.** Not part of this prototype.
