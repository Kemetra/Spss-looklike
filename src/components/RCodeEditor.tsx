import React, { useEffect, useImperativeHandle, useRef } from "react";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { HighlightStyle, StreamLanguage, bracketMatching, syntaxHighlighting } from "@codemirror/language";
import { r } from "@codemirror/legacy-modes/mode/r";
import { EditorState, Prec, RangeSetBuilder } from "@codemirror/state";
import { Decoration, Direction, EditorView, ViewPlugin, keymap, lineNumbers, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { ARABIC_RUN } from "./RText";

const arabicName = Decoration.mark({ class: "rs-arabic", attributes: { dir: "rtl" }, bidiIsolate: Direction.RTL });

function findArabicNames(view: EditorView): DecorationSet {
  const found = new RangeSetBuilder<Decoration>();
  for (const { from, to } of view.visibleRanges) {
    for (const run of view.state.sliceDoc(from, to).matchAll(ARABIC_RUN)) {
      found.add(from + run.index, from + run.index + run[0].length, arabicName);
    }
  }
  return found.finish();
}

/** Keeps `الالتزام ~ الرضا` in the order it was written, instead of swapping the two names on screen. */
const isolateArabicNames = ViewPlugin.fromClass(
  class {
    names: DecorationSet;
    constructor(view: EditorView) {
      this.names = findArabicNames(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) this.names = findArabicNames(update.view);
    }
  },
  {
    provide: (plugin) => {
      const names = (view: EditorView) => view.plugin(plugin)?.names ?? Decoration.none;
      return Prec.lowest([EditorView.decorations.of(names), EditorView.bidiIsolatedRanges.of(names)]);
    },
  },
);

const colours = HighlightStyle.define([
  { tag: tags.comment, color: "var(--text-muted)" },
  { tag: tags.string, color: "var(--state-warn-fg)" },
  { tag: tags.keyword, color: "var(--accent)", fontWeight: "600" },
  { tag: [tags.number, tags.atom, tags.bool], color: "var(--state-err-fg)" },
]);

export interface RCodeEditorHandle {
  insert: (text: string) => void;
}

export const RCodeEditor: React.FC<{
  value: string;
  labelledBy: string;
  onChange: (value: string) => void;
  onRun: () => void;
  /** Ctrl+S while the script is written is for the script, not for the thesis. */
  onSave?: () => void;
  ref?: React.Ref<RCodeEditorHandle>;
}> = ({ value, labelledBy, onChange, onRun, onSave, ref }) => {
  const host = useRef<HTMLDivElement | null>(null);
  const view = useRef<EditorView | null>(null);
  // The editor is built once and reads the latest of these from here.
  const latest = useRef({ value, onChange, onRun, onSave });
  useEffect(() => {
    latest.current = { value, onChange, onRun, onSave };
  });

  useEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: latest.current.value,
        extensions: [
          Prec.highest(
            keymap.of([
              {
                key: "Mod-Enter",
                run: () => {
                  latest.current.onRun();
                  return true;
                },
              },
              {
                key: "Mod-s",
                run: () => {
                  latest.current.onSave?.();
                  return latest.current.onSave !== undefined;
                },
              },
            ]),
          ),
          lineNumbers(),
          history(),
          bracketMatching(),
          StreamLanguage.define(r),
          syntaxHighlighting(colours),
          isolateArabicNames,
          // Tab is left alone, so that the keyboard can leave the editor.
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.contentAttributes.of({ id: "rs-code", "aria-labelledby": labelledBy, spellcheck: "false" }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) latest.current.onChange(update.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = editor;
    return () => editor.destroy();
  }, [labelledBy]);

  // A script opened from a file, or placed here by another part of the app.
  useEffect(() => {
    const editor = view.current;
    if (editor && editor.state.doc.toString() !== value) {
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } });
    }
  }, [value]);

  useImperativeHandle(ref, () => ({
    insert: (text) => {
      view.current?.dispatch(view.current.state.replaceSelection(text));
      view.current?.focus();
    },
  }));

  return <div ref={host} className="rs-editor" dir="ltr" />;
};
