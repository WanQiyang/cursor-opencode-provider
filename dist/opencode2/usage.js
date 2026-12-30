/**
 * Serves the Cursor account's usage through the `cursor.usage` RPC.
 *
 * Every Location's setup registers its own handler and watch over the shared
 * cache (`usage-cache.ts`), so a fetch by any session, Location or process
 * reaches every client through `changed`. Like Cursor IDE, nothing refreshes
 * while no client is watching: a turn end refreshes only after a client read
 * within the last ten minutes, and only for a session on a Cursor model.
 * While the display is off (`usage-ui.ts`) it reads no login and fetches nothing.
 */
import { CursorAuthError, isRejectedCredentialError } from "../errors.js";
import { errorMessage, trace } from "../debug.js";
import { cursorApiBaseURL, cursorWebsiteURL } from "../plugin-core.js";
import { CURSOR_PROVIDER_ID } from "../shared.js";
import { readUsage, usageAccountKey, UsageAccountChangedError, isUsageAccountChanged, USAGE_FRESH_MS, USAGE_REFRESH_MS, watchUsage, watchUsageDirectory, } from "../usage-cache.js";
import { fetchCursorUsage } from "../usage-fetch.js";
import { setUsageUiEnabled, usageUiEnabled } from "../usage-ui.js";
import { requireCursorAccessToken } from "./integration.js";
import { cursorUsageRpc } from "./usage-rpc.js";
const CONSUMER_WINDOW_MS = 10 * 60_000;
/** Read per fetch, like the login's: the environment names the hosts. */
function endpoints() {
    return { apiBaseURL: cursorApiBaseURL(), websiteBaseURL: cursorWebsiteURL() };
}
export async function registerCursorUsage(ctx, options = {}) {
    const rpc = ctx.rpc;
    if (!rpc)
        return undefined;
    const now = options.now ?? Date.now;
    let disposed = false;
    let lastReadAt = Number.NEGATIVE_INFINITY;
    // undefined while resolving a switch, null once a read confirmed a disconnect.
    let watching;
    /** Bumped whenever the followed account changes; a read that ends after a bump is stale. */
    let generation = 0;
    // A credential lookup can span a switch before it has a token to follow.
    let connection = 0;
    let registration;
    const files = options.cacheRoot ? { cacheRoot: options.cacheRoot } : {};
    /** The display switch as clients last heard it. */
    let enabled = true;
    let stopSwitch;
    const emit = (state) => {
        // While the display is off, usage read or stored meanwhile would turn it back on.
        if (disposed || !registration || (!enabled && !state.disabled))
            return;
        void registration.events.emit("changed", { ...state }).catch((error) => {
            trace(`opencode2 usage: changed event failed: ${errorMessage(error)}`);
        });
    };
    /** Follows the active account: one watch, replaced when the token's account changes. */
    const follow = (token) => {
        const { key } = usageAccountKey(token);
        if (disposed || watching?.key === key)
            return;
        unfollow();
        // A report the previous account's watch delivers after this is dropped.
        const stop = watchUsage(token, (state) => {
            if (watching?.stop === stop)
                emit(state);
        }, { ...files, now });
        watching = { key, stop };
    };
    const unfollow = () => {
        watching?.stop();
        watching = undefined;
        generation++;
    };
    const off = () => {
        enabled = false;
        return { snapshot: null, disabled: true };
    };
    /** Retry once if the host or another read changed accounts before delivery. */
    const serve = async (maxAgeMs, ignoreBackoff = false, restarted = false) => {
        if (disposed)
            return { snapshot: null };
        stopSwitch ??= watchUsageDirectory(followSwitch, files);
        if (!(await usageUiEnabled(files)))
            return off();
        if (disposed)
            return { snapshot: null };
        enabled = true;
        const started = connection;
        const beforeLookup = generation;
        const retry = () => {
            if (restarted || disposed)
                throw new UsageAccountChangedError();
            return serve(maxAgeMs, ignoreBackoff, true);
        };
        // The display check itself yields. Check account ownership after it, for
        // both a login error and a successful read, before returning or emitting.
        const finish = async (account, state) => {
            if (disposed)
                return state;
            if (!(await usageUiEnabled(files)))
                return off();
            return disposed || account === generation ? state : retry();
        };
        let token;
        try {
            token = await requireCursorAccessToken(ctx.integration);
        }
        catch (error) {
            if (disposed)
                return { snapshot: null };
            if (beforeLookup !== generation)
                return retry();
            if (error instanceof CursorAuthError && error.code === "no_credential") {
                // Concurrent confirmations of the same disconnect do not supersede each other.
                if (watching !== null) {
                    unfollow();
                    watching = null;
                }
                return finish(generation, { snapshot: null, error: "Connect Cursor to see its usage" });
            }
            return finish(generation, { snapshot: null, error: errorMessage(error) });
        }
        // The lookup can outlast a hide, disposal or a newer RPC reading the
        // active credential before OpenCode delivers its switch event.
        if (disposed)
            return { snapshot: null };
        if (!(await usageUiEnabled(files)))
            return off();
        if (disposed)
            return { snapshot: null };
        if (started !== connection)
            return retry();
        if (beforeLookup !== generation && watching?.key !== usageAccountKey(token).key)
            return retry();
        follow(token);
        const account = generation;
        // A superseded fetch must leave no failure backoff in the shared cache.
        const checkAccount = () => {
            if (account !== generation || !enabled)
                throw new UsageAccountChangedError();
        };
        try {
            const state = await readUsage(token, {
                maxAgeMs,
                ignoreBackoff,
                now,
                ...files,
                fetch: async (current) => {
                    checkAccount();
                    try {
                        return await fetchCursorUsage(current, { ...endpoints(), now, teamId: options.teamId });
                    }
                    catch (error) {
                        // A rejected token is renewed once, like a Run's (`callCredential`).
                        if (!isRejectedCredentialError(error))
                            throw error;
                        checkAccount();
                        let renewed;
                        try {
                            renewed = await requireCursorAccessToken(ctx.integration, { forceRefresh: true });
                        }
                        finally {
                            checkAccount();
                        }
                        // The active login may now be another account, whose usage is not this one's.
                        if (usageAccountKey(renewed).key !== usageAccountKey(current).key)
                            throw new UsageAccountChangedError();
                        return fetchCursorUsage(renewed, { ...endpoints(), now, teamId: options.teamId });
                    }
                },
            });
            return finish(account, state);
        }
        catch (error) {
            if (disposed) {
                if (isUsageAccountChanged(error))
                    return { snapshot: null };
                throw error;
            }
            if (account === generation && !isUsageAccountChanged(error))
                throw error;
            return retry();
        }
    };
    const followSwitch = async () => {
        if (await usageUiEnabled(files) === enabled)
            return;
        // Not awaited: a fetch must not hold back the directory's other listeners.
        void serve(USAGE_REFRESH_MS)
            .then(emit)
            .catch((error) => trace(`opencode2 usage: display switch failed: ${errorMessage(error)}`));
    };
    registration = await rpc.register(cursorUsageRpc, {
        get: async (input) => {
            lastReadAt = now();
            const refresh = input?.refresh === true;
            return serve(refresh ? USAGE_FRESH_MS : USAGE_REFRESH_MS, refresh);
        },
        setEnabled: async (input) => {
            lastReadAt = now();
            const written = await setUsageUiEnabled(input.enabled, { ...files, ...(input.ifUnset ? { ifUnset: true } : {}) });
            const state = await serve(USAGE_REFRESH_MS);
            if (written)
                emit(state);
            return state;
        },
    });
    const watched = () => !disposed && now() - lastReadAt <= CONSUMER_WINDOW_MS;
    return {
        executionEnded: (sessionID) => {
            if (!watched())
                return;
            void ctx.session.get({ sessionID })
                .then(async (info) => {
                if (info.model?.providerID !== CURSOR_PROVIDER_ID)
                    return;
                emit(await serve(USAGE_FRESH_MS));
            })
                .catch((error) => trace(`opencode2 usage: turn-end refresh failed: ${errorMessage(error)}`));
        },
        credentialChanged: () => {
            connection++;
            unfollow();
            if (!watched())
                return;
            void serve(USAGE_REFRESH_MS)
                .then(emit)
                .catch((error) => trace(`opencode2 usage: account refresh failed: ${errorMessage(error)}`));
        },
        dispose: async () => {
            disposed = true;
            unfollow();
            stopSwitch?.();
            await registration?.dispose();
        },
    };
}
