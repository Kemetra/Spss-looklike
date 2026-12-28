import type { ReadAs } from "./dataAnalysis";

/** Mirrors `study_pack.rs`: a whole study in one file, for another computer. */
export interface FileKnown {
  path: string;
  /** The contents that it was read with. */
  known: string[];
  /** The tables that were read from it, for a file that was only saved again. */
  tables: TableKnown[];
}
/** A table and how it was read; mirrors `file_now.rs`. */
export interface TableKnown extends ReadAs {
  contents: string;
}

export interface FoundFile {
  /** `beside`: not in its place, but in the folder that was looked in, with the same contents. `other`: a file there has only its name. */
  state: "here" | "changed" | "beside" | "other" | "gone";
  path: string | null;
  sha256: string | null;
  size: number | null;
}

export interface PackedFile {
  paths: string[];
  /** The contents that the person saw; null for a file that stays here. */
  sha256: string | null;
  /** What the list in the pack says about it. */
  about: Record<string, unknown>;
}

export interface UnpackedStudy {
  thesis: string;
  folder: string;
  files: number;
}
