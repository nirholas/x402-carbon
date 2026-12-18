/**
 * x402-carbon — agent client example (x402 v2).
 *
 * Full x402 flow: request → 402 → sign → verify → 200 artifact → settle.
 * Uses the official `@x402/fetch` client; it reads the `PAYMENT-REQUIRED`
 * header, signs for the rail it can pay on, and retries with `PAYMENT-SIGNATURE`.
 *
 *   PRIVATE_KEY=0xYourTestKey npm run client
 *
 * Fund the key with Base Sepolia USDC first: https://faucet.circle.com
 * A Solana signer is shown in the commented section at the bottom.
 */
import { decodePaymentRequiredHeader, decodePaymentResponseHeader } from "@x402/core/http";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { privateKeyToAccount } from "viem/accounts";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:4025";

async function main(): Promise<void> {
  // ---- 1. Look at the raw 402 first, so you can see both rails on offer ----
  const unpaid = await fetch(`${BASE_URL}/now?postcode=SW1A`);
  const header = unpaid.headers.get("PAYMENT-REQUIRED");
  if (unpaid.status === 402 && header) {
    const required = decodePaymentRequiredHeader(header);
    console.log("402 Payment Required — accepted rails:");
    for (const a of required.accepts) {
      console.log(`  ${a.network.padEnd(42)} ${a.amount} USDC atomic units → ${a.payTo}`);
    }
    console.log();
  }

  const privateKey = process.env.PRIVATE_KEY as `0x${string}` | undefined;
  if (!privateKey) {
    console.error("Set PRIVATE_KEY to a funded Base Sepolia key to complete the purchase.");
    process.exit(1);
  }

  // ---- 2. Pay and get the artifact ----
  const client = new x402Client().register("eip155:*", new ExactEvmScheme(privateKeyToAccount(privateKey)));
  const payFetch = wrapFetchWithPayment(fetch, client);

  {
    const res = await payFetch(`${BASE_URL}/now?postcode=SW1A`);
    if (!res.ok) {
      console.error(`GET /now failed: ${res.status}`, await res.text());
      process.exit(1);
    }
    console.log("=== GET /now ($0.001) ===");
    console.log(JSON.stringify(await res.json(), null, 2));

    const receipt = res.headers.get("PAYMENT-RESPONSE");
    if (receipt) console.log("receipt:", decodePaymentResponseHeader(receipt));
    console.log();
  }

  {
    const res = await payFetch(`${BASE_URL}/best-window`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({"durationMinutes":120,"postcode":"SW1A"}),
    });
    if (!res.ok) {
      console.error(`POST /best-window failed: ${res.status}`, await res.text());
      process.exit(1);
    }
    console.log("=== POST /best-window ($0.002) ===");
    console.log(JSON.stringify(await res.json(), null, 2));

    const receipt = res.headers.get("PAYMENT-RESPONSE");
    if (receipt) console.log("receipt:", decodePaymentResponseHeader(receipt));
    console.log();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

// ---------------------------------------------------------------------------
// Paying on the Solana rail instead
// ---------------------------------------------------------------------------
//
// The same 402 challenge also carries a Solana entry, for example on devnet:
//
//   {
//     "scheme": "exact",
//     "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
//     "amount": "1000",
//     "asset": "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",   // USDC mint
//     "payTo": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW",
//     "extra": { "feePayer": "<the facilitator's fee payer>" }
//   }
//
// Register the official SVM scheme next to (or instead of) the EVM one; the
// client picks whichever rail it has a signer for. The facilitator's fee payer
// covers the SOL network fee, so the buyer needs USDC only.
//
//   import { ExactSvmScheme } from "@x402/svm/exact/client";
//   import { createKeyPairSignerFromBytes } from "@solana/kit";
//   import { base58 } from "@scure/base";
//
//   const signer = await createKeyPairSignerFromBytes(base58.decode(process.env.SOLANA_PRIVATE_KEY!));
//   const client = new x402Client().register("solana:*", new ExactSvmScheme(signer));
//   const payFetch = wrapFetchWithPayment(fetch, client);
