/** Shared-state queries poll while the tab is visible so the other party's changes appear. */
export const livePolling = {
  refetchInterval: 20_000,
  refetchIntervalInBackground: false,
} as const;
