import {
  getNimiShell,
  isNimiConnectionRequiredResult,
  NIMI_CONNECTION_REQUIRED_REASON_CODE,
  requireNimiRuntime,
  waitForNimiShell,
  type NimiAppScope,
  type NimiAppSessionSnapshot,
  type NimiRequireRuntimeBlockedResult,
  type NimiRequireRuntimeOptions,
  type NimiRequireRuntimeResult,
  type NimiScopeChangeReason,
  type NimiShellElement,
} from '@nimiplatform/app-shell';

export { isNimiConnectionRequiredResult, NIMI_CONNECTION_REQUIRED_REASON_CODE };
export type { NimiRequireRuntimeBlockedResult, NimiRequireRuntimeOptions, NimiRequireRuntimeResult };

export type RequireRuntimeFn = (options?: NimiRequireRuntimeOptions) => Promise<NimiRequireRuntimeResult>;

export type AccountClearedReason = 'revoked' | 'signed-out' | 'session-changed';

let customRequireRuntime: RequireRuntimeFn | null = null;
const activeCancelHandlers = new Set<() => void>();

/**
 * Monotonic epoch incremented ONLY on true revocation (`snapshot.revoked === true`),
 * true sign-out (`identity.status === 'signed-out'` after a signed-in view), or
 * view/account switch (`viewKey` changed). Never incremented on transient disconnect
 * or `snapshot.view === null` while `revoked === false`.
 */
let accountEpoch = 0;
let activeViewKey: string | null = null;

export function getNimiAccountEpoch(): number {
  return accountEpoch;
}

export function getNimiActiveViewKey(): string | null {
  return activeViewKey;
}

export function resetNimiLifecycleStateForTests(): void {
  accountEpoch = 0;
  activeViewKey = null;
  activeCancelHandlers.clear();
  customRequireRuntime = null;
}

export function setRequireRuntimeOverride(fn: RequireRuntimeFn | null): void {
  customRequireRuntime = fn;
}

export async function guardNimiRuntime(
  options: NimiRequireRuntimeOptions,
): Promise<NimiRequireRuntimeResult> {
  const fn = customRequireRuntime ?? requireNimiRuntime;
  return fn(options);
}

export function registerActiveNimiOperation(cancel: () => void): () => void {
  activeCancelHandlers.add(cancel);
  return () => {
    activeCancelHandlers.delete(cancel);
  };
}

export function abortAllActiveNimiOperations(): number {
  const handlers = [...activeCancelHandlers];
  activeCancelHandlers.clear();
  for (const cancel of handlers) {
    try {
      cancel();
    } catch {
      // Best-effort cancellation on disconnect, sign-out, revocation, or unmount.
    }
  }
  return handlers.length;
}

export function getActiveNimiOperationCount(): number {
  return activeCancelHandlers.size;
}

export interface PassiveLifecycleObserverOptions {
  /** Called on transient disconnect (`retained: true`, same view). Never clears local habits or drafts. */
  readonly onTransientDisconnect?: () => void;
  /** Called ONLY on revocation, sign-out, or account switch. Must never delete device-local habits. */
  readonly onAccountCleared?: (reason: AccountClearedReason, epoch: number) => void;
  readonly resolveShell?: () => Promise<NimiShellElement | null>;
}

/**
 * Hard-cut App Shell 0.28.0 passive lifecycle observer.
 *
 * Sole authority contract:
 *   - `snapshot.revoked` (boolean) for revocation
 *   - `snapshot.view?.viewKey` (`NimiAppView | null`) for stable view/account identity
 *   - `snapshot.view === null` alone is NEVER treated as revocation
 *   - Transient disconnect preserves active work, drafts, and `accountEpoch`
 *   - True revocation, sign-out, or view switch increments `accountEpoch` and immediately
 *     aborts all active in-flight Nimi operations
 */
export function startPassiveNimiLifecycleObserver(
  options: PassiveLifecycleObserverOptions = {},
): () => void {
  let disposed = false;
  let attachedShell: NimiShellElement | null = null;
  let lastNotifiedRevoked = false;

  const advanceAccountEpoch = (reason: AccountClearedReason, nextViewKey: string | null) => {
    accountEpoch += 1;
    activeViewKey = nextViewKey;
    abortAllActiveNimiOperations();
    options.onAccountCleared?.(reason, accountEpoch);
  };

  const applySnapshot = (snapshot: NimiAppSessionSnapshot | null | undefined) => {
    if (!snapshot) return;

    const nextViewKey = snapshot.view?.viewKey ?? null;

    if (snapshot.revoked) {
      if (!lastNotifiedRevoked || activeViewKey !== null) {
        lastNotifiedRevoked = true;
        advanceAccountEpoch('revoked', null);
      } else {
        abortAllActiveNimiOperations();
      }
      return;
    }
    lastNotifiedRevoked = false;

    if (snapshot.identity.status === 'signed-out') {
      if (activeViewKey !== null) {
        advanceAccountEpoch('signed-out', null);
      } else {
        abortAllActiveNimiOperations();
      }
      return;
    }

    // Account/view switch: previous signed-in viewKey replaced by a distinct viewKey.
    if (nextViewKey !== null && activeViewKey !== null && nextViewKey !== activeViewKey) {
      advanceAccountEpoch('session-changed', nextViewKey);
      return;
    }

    if (nextViewKey !== null) {
      activeViewKey = nextViewKey;
    }
    // Note: if `snapshot.view === null` with `revoked === false` and identity !== 'signed-out'
    // (e.g. 'checking' or 'unavailable'), do NOT treat it as revocation and do NOT increment epoch.
  };

  const handleStateChange = (event: Event) => {
    const detail = (event as CustomEvent<{ readonly snapshot?: NimiAppSessionSnapshot }>).detail;
    applySnapshot(detail?.snapshot ?? attachedShell?.snapshot);
  };

  const handleScopeChange = (event: Event) => {
    const detail = (
      event as CustomEvent<{
        readonly scope?: NimiAppScope | null;
        readonly viewKey?: string | null;
        readonly retained?: boolean;
        readonly reason?: NimiScopeChangeReason;
      }>
    ).detail;

    const snapshot = attachedShell?.snapshot;
    if (snapshot) {
      applySnapshot(snapshot);
    }

    const nextScope = detail ? (detail.scope ?? null) : (attachedShell?.scope ?? null);
    const nextViewKey = detail?.viewKey ?? snapshot?.view?.viewKey ?? null;

    if (nextViewKey !== null && activeViewKey !== null && nextViewKey !== activeViewKey) {
      advanceAccountEpoch('session-changed', nextViewKey);
      return;
    }
    if (nextViewKey !== null && !snapshot?.revoked) {
      activeViewKey = nextViewKey;
    }

    if (!nextScope) {
      abortAllActiveNimiOperations();
      if (detail?.reason === 'revoked') {
        if (!lastNotifiedRevoked) {
          lastNotifiedRevoked = true;
          advanceAccountEpoch('revoked', null);
        }
      } else if (detail?.reason === 'signed-out') {
        if (activeViewKey !== null) {
          advanceAccountEpoch('signed-out', null);
        }
      } else if (detail?.reason === 'session-changed') {
        advanceAccountEpoch('session-changed', nextViewKey);
      } else {
        // Transient or manual disconnect with same retained view — never clears habits or drafts.
        options.onTransientDisconnect?.();
      }
    }
  };

  const handleDisconnected = (event: Event) => {
    const detail = (
      event as CustomEvent<{ readonly manual?: boolean; readonly retained?: boolean }>
    ).detail;
    abortAllActiveNimiOperations();
    if (detail?.retained !== false) {
      options.onTransientDisconnect?.();
    }
  };

  const handleRevoked = () => {
    if (!lastNotifiedRevoked || activeViewKey !== null) {
      lastNotifiedRevoked = true;
      advanceAccountEpoch('revoked', null);
    } else {
      abortAllActiveNimiOperations();
    }
  };

  const attach = (shell: NimiShellElement) => {
    if (disposed || attachedShell === shell) return;
    attachedShell = shell;
    if (shell.snapshot) {
      applySnapshot(shell.snapshot);
    }
    shell.addEventListener('nimi:state-change', handleStateChange);
    shell.addEventListener('nimi:scope-change', handleScopeChange);
    shell.addEventListener('nimi:disconnected', handleDisconnected);
    shell.addEventListener('nimi:revoked', handleRevoked);
  };

  const immediate = getNimiShell();
  if (immediate) {
    attach(immediate);
  } else {
    const resolver =
      options.resolveShell ??
      (() => waitForNimiShell({ timeoutMs: 3000 }).catch(() => null));
    void resolver().then((shell) => {
      if (!disposed && shell) {
        attach(shell);
      }
    });
  }

  return () => {
    disposed = true;
    if (attachedShell) {
      attachedShell.removeEventListener('nimi:state-change', handleStateChange);
      attachedShell.removeEventListener('nimi:scope-change', handleScopeChange);
      attachedShell.removeEventListener('nimi:disconnected', handleDisconnected);
      attachedShell.removeEventListener('nimi:revoked', handleRevoked);
      attachedShell = null;
    }
  };
}
