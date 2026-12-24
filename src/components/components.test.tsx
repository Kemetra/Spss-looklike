import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { StatusBadge } from "./StatusBadge";
import { EvidenceTable } from "./EvidenceTable";
import { GateCard } from "./GateCard";
import { ConfirmDialog } from "./ConfirmDialog";
import { I18nProvider } from "../i18n";
import type { ParsedTable } from "../types/domain";

describe("StatusBadge", () => {
  it("distinguishes finished_process from scientific verified (never uses success green for exit code alone)", () => {
    const { container } = render(<StatusBadge status="finished_process" />);
    expect(screen.getByText("Process Exited")).toBeInTheDocument();
    expect(container.firstChild).not.toHaveClass("status-ok");
    expect(container.firstChild).toHaveClass("status-info");
  });

  it("renders visible text labels alongside status semantics", () => {
    render(<StatusBadge status="inadmissible" />);
    expect(screen.getByText("Inadmissible")).toBeInTheDocument();
  });
});

describe("EvidenceTable", () => {
  const sampleTable: ParsedTable = {
    artifactId: "art:1",
    relativePath: "outputs/demo/coefs.csv",
    sha256: "abcdef0123456789abcdef",
    schemaKind: "coefficients",
    sensitivity: "aggregate_non_sensitive",
    headers: ["term_id", "estimate", "warning"],
    rows: [
      [
        { raw: "LSQ_DISC", numeric: null, isNa: false },
        { raw: "-0.0418203315", numeric: -0.0418203315, isNa: false },
        { raw: "negative_nonsig", numeric: null, isNa: false },
      ],
      [
        { raw: "CONTROL_AGE", numeric: null, isNa: false },
        { raw: "NA", numeric: null, isNa: true },
        { raw: "missing_in_spec", numeric: null, isNa: false },
      ],
    ],
    totalRows: 2,
    truncated: false,
    warnings: ["Sample warning preserved"],
    malformedRows: 0,
    estimatorSummary: "OLS",
    sampleNSummary: "362",
  };

  it("preserves NA as NA (never zero), keeps negative rows, and toggles full stored precision", () => {
    render(
      <I18nProvider>
        <EvidenceTable table={sampleTable} />
      </I18nProvider>,
    );
    expect(screen.getAllByText("NA").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("-0.0418")).toBeInTheDocument();
    expect(screen.getByText("Sample warning preserved")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Display: 4 decimals/i }));
    expect(screen.getByText("-0.0418203315")).toBeInTheDocument();
    expect(screen.getAllByText("NA").length).toBeGreaterThanOrEqual(1);
  });
});

describe("GateCard", () => {
  it("explains why an analysis is blocked with owner and next safe action", () => {
    render(
      <GateCard
        check={{
          category: "academic_approval",
          status: "blocked",
          title: "Missing documented approval (approval_stage06=false)",
          detail: "Flag is false in R/config.R.",
          blockingSource: "approval:approval_stage06",
          nextSafeAction: "Obtain supervisor approval externally.",
          responsibleHuman: "Supervisor / Researcher",
        }}
      />,
    );
    expect(screen.getByText("Supervisor approval is not recorded")).toBeInTheDocument();
    expect(screen.getByTitle("approval:approval_stage06")).toBeInTheDocument();
    expect(screen.getByText(/Supervisor \/ Researcher/)).toBeInTheDocument();
  });
});

describe("ConfirmDialog", () => {
  it("requires explicit checkbox acknowledgment and supports Escape cancel", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Confirm Launch"
        description="Check preview."
        confirmLabel="Launch Now"
        requireAckLabel="I acknowledge the gate state."
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    const confirmBtn = screen.getByRole("button", { name: "Launch Now" });
    expect(confirmBtn).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(confirmBtn).toBeEnabled();
    fireEvent.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe("EvidenceTable filtering", () => {
  const filterTable: ParsedTable = {
    artifactId: "art:2",
    relativePath: "outputs/demo/coefs.csv",
    sha256: "abcdef0123456789abcdef",
    schemaKind: "coefficients",
    sensitivity: "aggregate_non_sensitive",
    headers: ["term_id", "estimate", "warning"],
    rows: [
      [
        { raw: "LSQ_TIME", numeric: null, isNa: false },
        { raw: "0.2841", numeric: 0.2841, isNa: false },
        { raw: "none", numeric: null, isNa: false },
      ],
      [
        { raw: "CONTROL_AGE", numeric: null, isNa: false },
        { raw: "NA", numeric: null, isNa: true },
        { raw: "missing_in_spec", numeric: null, isNa: false },
      ],
    ],
    totalRows: 2,
    truncated: false,
    warnings: [],
    malformedRows: 0,
  };

  it("narrows visible rows read-only, keeps NA chips, and restores all rows when cleared", () => {
    render(
      <I18nProvider>
        <EvidenceTable table={filterTable} />
      </I18nProvider>,
    );
    const input = screen.getByPlaceholderText(/Filter rows/i);
    fireEvent.change(input, { target: { value: "CONTROL_AGE" } });
    expect(screen.getByText("1 / 2 rows")).toBeInTheDocument();
    expect(screen.queryByText("LSQ_TIME")).not.toBeInTheDocument();
    expect(screen.getAllByText("NA").length).toBeGreaterThanOrEqual(1);

    fireEvent.change(input, { target: { value: "" } });
    expect(screen.getByText("LSQ_TIME")).toBeInTheDocument();
    expect(screen.getByText("2 rows")).toBeInTheDocument();
  });
});

describe("ChartFrame exports & toggle", () => {
  it("renders SVG and PNG export buttons in chart mode and toggles cleanly to table view", async () => {
    const { ChartFrame } = await import("./charts/ChartFrame");
    const sampleTable: ParsedTable = {
      artifactId: "art:3",
      relativePath: "outputs/demo/diag.csv",
      sha256: "1234567890abcdef",
      schemaKind: "diagnostics",
      sensitivity: "aggregate_non_sensitive",
      headers: ["variable", "missing_pct"],
      rows: [
        [
          { raw: "SLEEP_Q", numeric: null, isNa: false },
          { raw: "1.8", numeric: 1.8, isNa: false },
        ],
      ],
      totalRows: 1,
      truncated: false,
      warnings: [],
      malformedRows: 0,
    };
    render(
      <I18nProvider>
        <ChartFrame
          title="Demo Diagnostic"
          subtitle="Test subtitle"
          sourcePath="outputs/demo/diag.csv"
          option={{ xAxis: { type: "category", data: ["SLEEP_Q"] }, yAxis: { type: "value" }, series: [{ type: "bar", data: [1.8] }] }}
          table={sampleTable}
          caveat="Test caveat"
        />
      </I18nProvider>,
    );
    expect(screen.getByRole("button", { name: /Export SVG/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Export PNG/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Table View/i }));
    expect(screen.getByText("SLEEP_Q")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Export SVG/i })).not.toBeInTheDocument();
  });
});
