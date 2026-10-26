import { defineJobs } from './definitions.js';

/** Every job type the platform runs. The API enqueues these; apps/worker handles them. */
export const JOBS = defineJobs({});

export type Jobs = typeof JOBS;
