import type { CursorSession } from "./session.js";
/**
 * Bring a child's transcript file up to date and return its path. Like Cursor IDE, a slow or failed
 * update still returns the path of the file as it is; no path when there can be no file.
 */
export declare function saveChildTranscript(session: CursorSession, child: string, permitted?: () => boolean): Promise<string | undefined>;
/**
 * Cursor appends to a transcript while the child works. Here the file is rewritten before a request
 * that names it runs, whichever tool reads it.
 */
export declare function refreshMentionedTranscripts(session: CursorSession, request: unknown): Promise<void>;
