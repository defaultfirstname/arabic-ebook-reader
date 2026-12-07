/**
 * @license BSD-3-Clause
 * Copyright (c) 2026, ッツ Reader Authors
 * All rights reserved.
 */

// Historical v5/v6 record shape; no runtime tracking dependency.
export interface ReadingGoal {
  timeGoal: number;
  characterGoal: number;
  goalFrequency: 'daily' | 'weekly' | 'monthly';
  goalStartDate: string;
  lastGoalModified: number;
}
