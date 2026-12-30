import type { NativeVideo } from "../native-media.js";
/** Verify the encoded AgentClientMessage, before compression. Keep only
 * digests during this Run. A receipt must preserve order and multiplicity. */
export declare function encodedVideoHashes(request: Uint8Array, expected: readonly NativeVideo[]): string[];
/** Only this video action's own injected messages may follow the receipt.
 * Never search past another user's message, a repeated id or a missing blob. */
export declare function videoReceipt(checkpoint: Uint8Array | undefined, runId: string, expected: readonly string[], resolve: (id: Uint8Array) => Uint8Array | undefined, followupHashes?: ReadonlyMap<string, string>): boolean;
