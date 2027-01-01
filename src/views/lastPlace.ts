/**
 * Where the person was on a page before they went to another one, until another thesis or file is opened. Nothing of it is saved with a
 * thesis, and a place that is no longer there is simply not used.
 */
export const lastPlace: {
  /** What was typed to find an analysis, as long as none was picked. */
  filter: string;
  /** The open part of the results chapter. */
  part: string | null;
  /** The tab of a result, and the kind of analysis that it belongs to. */
  tab: { kind: string; id: string } | null;
  /** The person is on the way to the thesis map to paste hypotheses there. */
  pasting: boolean;
  /** The part of the questionnaire's page that a press on another page leads to, and the column that it is about. */
  going: { id: string; column?: string; file?: string } | null;
} = { filter: "", part: null, tab: null, pasting: false, going: null };

/** Another file or thesis has other results and questions. The way to paste hypotheses goes on: it leads to the map of what is open. */
export const forgetPlaces = () => void Object.assign(lastPlace, { filter: "", part: null, tab: null, going: null });
