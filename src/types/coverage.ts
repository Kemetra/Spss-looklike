/** Mirrors `coverage.rs`, and what the person says about the people who were asked. */

export interface Frame {
  pair: string | null;
  role: string | null;
  roles: [string, string];
  group: string | null;
  person: string | null;
  /** The two people whom the sheet for the answers names, or nothing. */
  expected: string[];
}

/** Every code is in exactly one of `whole`, `halves`, `sameRole`, `tooMany` and `unclearRole`. */
export interface Pairs {
  codes: number;
  whole: number;
  /** Only the first role, only the second, one person whose role is not known. */
  halves: [number, number, number];
  sameRole: number;
  tooMany: number;
  unclearRole: number;
  byRole: [number, number];
  unnamed: number;
  alike: number;
  twoPlaces: number;
}

export interface Coverage {
  rows: number;
  onlyCodes: number;
  /** The names of all columns of the file. */
  columns: string[];
  pairColumns: string[];
  roleColumns: string[];
  /** For each of the role columns: those of the two people of the sheet that are there, as the file writes them, and whether others are. */
  roleFits: { found: (string | null)[]; others: boolean }[];
  groupColumns: string[];
  refused: ("pair" | "role" | "group")[];
  roleAnswers: string[];
  pairs: Pairs | null;
  groups: { text: string; people: number; pairs: number; whole: number }[];
}

/** Numbers as the person wrote them. */
export interface Asked {
  /** Everybody who could take part. */
  eligible: string;
  /** Everybody who got the questionnaire. */
  asked: string;
}

export interface AskedOf extends Asked {
  groups: (Asked & { column: string; name: string })[];
}

/** People and pairs are kept apart, so that a number never changes its meaning when the other one is looked at. */
export interface CoverageForm {
  pair: string;
  role: string;
  roles: [string, string];
  group: string;
  /** Whole pairs that the study needs. */
  needed: string;
  people: AskedOf;
  pairs: AskedOf;
}
