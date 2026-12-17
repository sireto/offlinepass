import dynamic from "next/dynamic";

// Resolves to the prototype only when built with NEXT_PUBLIC_PASSKEY_LAB=1
// (see next.config.js); otherwise to a stub with no crypto code.
const PasskeyLab = dynamic(() => import("@app/lab/passkey-lab"), { ssr: false });

export default function PasskeyLabPage() {
  return <PasskeyLab />;
}
