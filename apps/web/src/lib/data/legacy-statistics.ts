/**
 * @license BSD-3-Clause
 * Copyright (c) 2026, ッツ Reader Authors
 * All rights reserved.
 */

// Temporary compatibility definitions for legacy storage and sync; removed in later stages.
import type { BooksDbStatistic } from '#lib/data/database/books-db/versions/books-db';

export enum TrackerAutoPause {
  OFF = 'off',
  MODERATE = 'moderate',
  STRICT = 'strict'
}

export enum TrackerSkipThresholdAction {
  IGNORE = 'ignore',
  PAUSE = 'pause'
}

export enum ReadingGoalFrequency {
  DAILY = 'daily',
  WEEKLY = 'weekly',
  MONTHLY = 'monthly'
}

export enum StatisticsTab {
  OVERVIEW = 'Overview',
  SUMMARY = 'Summary'
}

export enum StatisticsRangeTemplate {
  TODAY = 'Today',
  WEEK = 'This Week',
  MONTH = 'This Month',
  YEAR = 'This Year',
  CUSTOM = 'Custom'
}

export enum StatisticsReadingDataAggregationMode {
  NONE = 'None',
  DATE = 'Date',
  TITLE = 'Title'
}

export enum HeatmapDataAggregration {
  ALL_TIME = 'allTime',
  YEAR = 'year'
}

export interface BookStatistic extends BooksDbStatistic {
  id: string;
  averageReadingTime: number;
  averageWeightedReadingTime: number;
  averageCharactersRead: number;
  averageWeightedCharactersRead: number;
  averageReadingSpeed: number;
  averageWeightedReadingSpeed: number;
}

export function getDefaultStatistic(title: string, dateKey: string): BooksDbStatistic {
  return {
    title,
    dateKey,
    charactersRead: 0,
    readingTime: 0,
    minReadingSpeed: 0,
    altMinReadingSpeed: 0,
    lastReadingSpeed: 0,
    maxReadingSpeed: 0,
    lastStatisticModified: Date.now()
  };
}
