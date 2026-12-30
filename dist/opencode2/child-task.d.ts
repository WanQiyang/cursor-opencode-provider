import type { ChildTasks } from "../child-task.js";
import type { SessionDomain } from "./types.js";
/**
 * OpenCode 2 returns a background child's id in the `subagent` tool's structured
 * result (v2.6.7 packages/core/src/tool/plugin/subagent.ts, `backgroundResult`).
 * The AI SDK reduces that result to prose, which anything can print. Keep the id
 * from the structured receipt, and only for the host call this Run is waiting on.
 */
export declare function captureChildLaunch(parent: string, callID: string, value: unknown): boolean;
/**
 * Read children through the plugin's session API, and report one as OpenCode's
 * own `<background-result>` does: the last assistant message's text, or why the
 * child failed. `parentID` is the ownership check OpenCode's `subagent` tool
 * makes, so it holds across Runs and restarts. Ownership and activity are
 * checked again after reading the messages, so a follow-up that starts
 * meanwhile reports `running` instead of the previous answer. Reasoning is only
 * in the transcript, as in Cursor's, and tool output only in the child.
 */
export declare function hostChildTasks(host: Pick<SessionDomain, "get" | "context" | "list">): ChildTasks;
