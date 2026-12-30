import type { StrictRawField } from "./struct.js";
/** Recognize the same text-only UserMessage in an appended update or a checkpoint.
 * Preserve the original bytes so a receipt can compare exactly what was sent. */
export declare function injectionEcho(message: readonly StrictRawField[] | undefined): {
    id: Uint8Array<ArrayBufferLike>;
    text: Uint8Array<ArrayBufferLike>;
} | undefined;
