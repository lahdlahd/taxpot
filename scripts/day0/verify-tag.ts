/** Read-only: shows the ERC-8021 attribution on any Celo transaction. Usage: npm run day0:verify-tag -- 0xHASH */
import { verifyTx } from "@celo/attribution-tags";
import type { Hex } from "viem";
import { publicClient } from "../../src/lib/chain.js";

const hash = process.argv[2] as Hex | undefined;
if (!hash?.startsWith("0x")) throw new Error("Usage: npm run day0:verify-tag -- 0xTRANSACTION_HASH");
console.log(JSON.stringify(await verifyTx({ client: publicClient, hash }), null, 2) ?? "untagged");
