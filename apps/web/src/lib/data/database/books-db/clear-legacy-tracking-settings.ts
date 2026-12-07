/**
 * @license BSD-3-Clause
 * Copyright (c) 2026, ッツ Reader Authors
 * All rights reserved.
 */

// Exact retired keys only: preserve reader preferences, exports and storage connections.
const retiredKeys = [
  'statisticsMergeMode',
  'readingGoalsMergeMode',
  'pauseTrackerOnCustomPointChange',
  'keepLocalStatisticsOnDeletion',
  'overwriteBookCompletion',
  'startDayHoursForTracker',
  'statisticsEnabled',
  'trackerAutoPause',
  'openTrackerOnCompletion',
  'addCharactersOnCompletion',
  'trackerAutoStartTime',
  'trackerIdleTime',
  'trackerForwardSkipThreshold',
  'trackerBackwardSkipThreshold',
  'trackerSkipThresholdAction',
  'trackerPopupDetection',
  'adjustStatisticsAfterIdleTime',
  'readingGoal',
  'lastBlurredTrackerItems',
  'lastSyncedSettingsSource',
  'lastSyncedSettingsTarget',
  'lastReadingGoalsModified',
  'lastStatisticsTab',
  'lastStatisticsRangeTemplate',
  'lastStatisticsStartDate',
  'lastStatisticsEndDate',
  'lastStartDayOfWeek',
  'lastReadingTimeDataSource',
  'lastCharactersDataSource',
  'lastReadingSpeedDataSource',
  'lastPrimaryReadingDataAggregationMode',
  'confirmStatisticsDeletion',
  'lastStatisticsFilterDateRangeOnly',
  'lastStatisticsFilterShowSelectedTitlesOnly',
  'lastReadingDataHeatmapAggregationMode',
  'lastReadingGoalsHeatmapAggregationMode',
  'lastStatisticsSummarySortProperty',
  'lastStatisticsSummarySortDirection'
] as const;

export function clearLegacyTrackingSettings(storage: Pick<Storage, 'removeItem'>) {
  for (const key of retiredKeys) storage.removeItem(key);
}
