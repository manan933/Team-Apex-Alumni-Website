/**
 * ==========================================================================
 * GIET UNIVERSITY ALUMNI NETWORK — OFFLINE FALLBACK STRUCTURAL CONSTANTS
 * All real alumni records live in Turso DB (imported via college spreadsheet).
 * Placeholder sample alumni have been removed cleanly.
 * ==========================================================================
 */

export const INITIAL_STATS = {
  totalAlumni: 0,
  citiesCount: 0,
  donorsCount: 0,
  yearsCount: new Date().getFullYear() - 1997
};

export const INITIAL_ALUMNI = [];
export const INITIAL_SUBMISSIONS = [];
export const INITIAL_VIDEOS = [];
