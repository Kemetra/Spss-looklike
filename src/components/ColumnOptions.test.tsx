// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import type { DataColumn } from "../types/dataAnalysis";
import { madeFirst } from "../views/analysisChoices";
import { ColumnOptions } from "./ColumnOptions";

afterEach(cleanup);

const column = (name: string, more: Partial<DataColumn> = {}) => ({ key: name, name, origin: null, ...more }) as DataColumn;
const columns = [column("Respondent ID", { aboutReply: true }), column("gender"), column("Start Date", { aboutReply: true }), column("age"), column("Loyalty", { origin: { type: "score", items: [], reversed: [], total: false } as never })];

it("puts what the person made first, and what is about the reply itself last", () => {
  expect(madeFirst(columns).map((c) => c.name)).toEqual(["Loyalty", "gender", "age", "Respondent ID", "Start Date"]);
  const show = (list: DataColumn[]) => {
    render(
      <I18nProvider>
        <select>
          <ColumnOptions columns={list} />
        </select>
      </I18nProvider>,
    );
    return [...document.querySelectorAll("optgroup")].map((g) => [...g.querySelectorAll("option")].map((o) => o.value));
  };
  expect(show(columns)).toEqual([["Loyalty"], ["gender", "age"], ["Respondent ID", "Start Date"]]);
  cleanup();
  // One kind of columns needs no title.
  expect(show([column("gender"), column("age")])).toEqual([]);
  expect(document.querySelectorAll("option")).toHaveLength(2);
});
