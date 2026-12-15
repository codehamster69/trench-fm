"use client";
import { useState } from "react";
import QRCode from "qrcode";
import { Connection, PublicKey, clusterApiUrl } from "@solana/web3.js";
import { buildRequestTransaction, buildSolanaPayUrl } from "@/lib/requestTx";
import type { RequestsResponse } from "@/lib/types";

const ENV_STATION = process.env.NEXT_PUBLIC_STATION_WALLET || "DEDeR5C4xW35PgFMeGrrgNZ8RSdjeLTnXUvE3wrr1ESG";
const ENV_CLUSTER = (process.env.NEXT_PUBLIC_SOLANA_CLUSTER || "devnet") as "devnet" | "mainnet-beta";
const ENV_PRICE = Number(process.env.NEXT_PUBLIC_REQUEST_PRICE_SOL || "0.001");

const short = (s: string) => (s.length > 10 ? `${s.slice(0, 4)}…${s.slice(-4)}` : s);
const isMint = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);

type Provider = {
  connect: () => Promise<{ publicKey: { toString(): string } }>;
  signAndSendTransaction: (tx: unknown) => Promise<{ signature: string } | string>;
};

export default function RequestPanel({ data, suggest = [] }: { data: RequestsResponse | null; suggest?: { symbol: string; mint: string }[] }) {
  const station = data?.station || ENV_STATION || null;
  const cluster = data?.cluster || ENV_CLUSTER;
  const price = data?.priceSol ?? ENV_PRICE;
  const [mint, setMint] = useState("");
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "ok" | "err"; msg: string; sig?: string }>({ kind: "idle", msg: "" });
  const [qr, setQr] = useState<string | null>(null);
  const valid = isMint(mint.trim());
  const disabled = !station;
  const explorer = (sig: string) => `https://explorer.solana.com/tx/${sig}${cluster === "devnet" ? "?cluster=devnet" : ""}`;

  async function payPhantom() {
    if (!station || !valid) return;
    const w = window as unknown as { phantom?: { solana?: Provider }; solana?: Provider };
    const provider = w.phantom?.solana ?? w.solana;
    if (!provider) {
      setStatus({ kind: "err", msg: "No Solana wallet found. Install Phantom or use the QR code." });
      return;
    }
    try {
      setStatus({ kind: "busy", msg: "Connecting wallet…" });
      const res = await provider.connect();
      const payer = new PublicKey(res.publicKey.toString());
      const connection = new Connection(clusterApiUrl(cluster === "devnet" ? "devnet" : "mainnet-beta"), "confirmed");
      setStatus({ kind: "busy", msg: "Approve the transaction in your wallet…" });
      const tx = await buildRequestTransaction(connection, payer, new PublicKey(station), mint.trim(), price);
      const out = await provider.signAndSendTransaction(tx);
      const sig = typeof out === "string" ? out : out.signature;
      setStatus({ kind: "busy", msg: "Sent. Confirming…", sig });
      try {
        await connection.confirmTransaction(sig, "confirmed");
        setStatus({ kind: "ok", msg: "Confirmed! The DJ will pick it up on the next cycle.", sig });
      } catch {
        setStatus({ kind: "ok", msg: "Sent. Waiting for confirmation, check the explorer.", sig });
      }
    } catch (e) {
      setStatus({ kind: "err", msg: e instanceof Error ? e.message : "Payment failed" });
    }
  }

  async function testRequest() {
    if (!valid) return;
    setStatus({ kind: "busy", msg: "Airdropping devnet SOL to a throwaway listener wallet and sending the request…" });
    try {
      const r = await fetch("/api/demo-request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mint: mint.trim() }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Test request failed");
      setStatus({ kind: "ok", msg: "Paid onchain from a test wallet. The DJ will pick it up within 15 seconds.", sig: d.signature });
    } catch (e) {
      setStatus({ kind: "err", msg: e instanceof Error ? e.message : "Test request failed" });
    }
  }

  async function showQr() {
    if (!station || !valid) return;
    try {
      const url = buildSolanaPayUrl(station, price, mint.trim());
      setQr(await QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: "#1a1205", light: "#b6ff3b" } }));
    } catch (e) {
      setStatus({ kind: "err", msg: e instanceof Error ? e.message : "Could not build QR" });
    }
  }

  return (
    <section className="req">
      <h2>request line ☎️ <span>put a token on air</span></h2>
      <p className="muted">
        Pay {price} SOL ({cluster}) with a token mint in the memo. The DJ drops a segment on it, with receipts.
      </p>
      {disabled && <p className="warn">Request line offline: station wallet not configured.</p>}
      <input
        className="mint"
        placeholder="Token mint address (base58)"
        value={mint}
        disabled={disabled}
        onChange={(e) => {
          setMint(e.target.value);
          setQr(null);
        }}
        spellCheck={false}
      />
      {suggest.length > 0 && (
        <p className="tiny muted">
          try one on rotation:{" "}
          {suggest.slice(0, 4).map((t) => (
            <button key={t.mint} className="chip" onClick={() => { setMint(t.mint); setQr(null); }}>
              ${t.symbol}
            </button>
          ))}
        </p>
      )}
      {mint && !valid && <p className="warn">Mint should be 32-44 base58 characters.</p>}
      <div className="row">
        <button className="btn" disabled={disabled || !valid || status.kind === "busy"} onClick={payPhantom}>
          pay with phantom
        </button>
        <button className="btn" disabled={disabled || !valid} onClick={showQr}>
          solana pay qr
        </button>
        {cluster === "devnet" && (
          <button className="btn" disabled={!valid || status.kind === "busy"} onClick={testRequest} title="Uses a throwaway devnet wallet funded by the devnet faucet">
            no wallet? free devnet test
          </button>
        )}
      </div>
      {qr && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="qr" src={qr} alt="Solana Pay QR code" width={220} height={220} />
      )}
      {status.kind !== "idle" && (
        <p className={status.kind === "err" ? "warn" : "ok"}>
          {status.msg}{" "}
          {status.sig && (
            <a href={explorer(status.sig)} target="_blank" rel="noreferrer">
              view tx
            </a>
          )}
        </p>
      )}
      <h3>recent requests</h3>
      <ul className="reqlist">
        {(data?.requests ?? []).length === 0 && <li className="muted">No requests yet. Be the first.</li>}
        {(data?.requests ?? []).map((r) => (
          <li key={r.signature}>
            <span className="mono">{short(r.payer)}</span>
            <span className="mono">{short(r.mint)}</span>
            <span className={`tag ${r.status}`}>{r.status === "ok" ? "on air" : r.status.replace("_", " ")}</span>
            <a href={r.explorerUrl} target="_blank" rel="noreferrer">
              tx
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
