import { type CursorSession } from "./session.js";
/** What the host adapter may tell a Run about a background child. */
export type ChildTaskState = {
    state: "running" | "missing";
} | {
    state: "failed";
    error: string;
} | {
    state: "complete";
    text: string;
    calls: number;
};
export type ChildTasks = {
    read(parent: string, child: string): Promise<ChildTaskState>;
    /** The parent's oldest child that is still working. */
    firstRunning(parent: string): Promise<string | undefined>;
    /** The child's messages as Cursor's transcript lines, or undefined when it is not this parent's. */
    transcript(parent: string, child: string): Promise<string | undefined>;
};
/** `timeoutMs` is set for `SubagentAwait` only. Cursor bounds the other form by aborting the exec. */
export type ChildWait = {
    agentId: string;
    timeoutMs?: number;
};
/** Undefined admits a new wait. A repeated open exec already owns its reply.
 * The pump must drain excess replies inline to bound the write queue too. */
export declare function childWaitRefusal(session: CursorSession, id: number, wait: ChildWait): Uint8Array[] | undefined;
/**
 * Cursor's two requests to wait for a background child, or undefined for any other exec:
 * - `subagent_await_args` #37, which Cursor IDE answers (`awaitBackgroundSubagentBounded`);
 * - `subagent_args` #28 with a resume id, read-only, without a prompt and not itself in the
 *   background, which Cursor CLI answers (`isAwaitBackgroundMode`). Any other #28 launches or
 *   resumes a child.
 */
export declare function childWaitRequest(exec: Record<string, unknown>): ChildWait | undefined;
/**
 * Answer a wait as the Cursor client that owns the request does: once the child settles, when
 * `timeoutMs` has passed, or when Cursor aborts the exec. It runs beside the pump, so Cursor's
 * other requests are still answered. A closed, stopped or replaced Run takes no answer. Resolves
 * when the wait ends.
 */
export declare function awaitChildTask(session: CursorSession, execId: number, wait: ChildWait, permitted: () => boolean): Promise<void>;
