use crate::evidence::parse_csv_evidence;
use crate::look::Look;
use crate::models::{
    Artifact, ArtifactSensitivity, ComparabilityCategory, ComparisonResult, HumanAnnotation,
    ParsedTable, ProcessStatus, ReproducibilityPassport, ResearchHypothesis, ResearchPlanRevision,
    RunRecord, ScientificStatus, Workspace, WorkspaceHealth,
};
use crate::table_shape::{
    chapter_numbers, goes_on, marked, on_pages, unbroken, with_numbers_kept, Head,
};
use std::fmt::Write as _;
use std::io::{Cursor, Write};
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, DateTime, ZipWriter};

pub(crate) fn xml_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            c if c.is_control() && c != '\n' && c != '\r' && c != '\t' => {}
            c => out.push(c),
        }
    }
    out
}

pub(crate) fn html_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

pub struct DocxInput<'a> {
    pub workspace: &'a Workspace,
    pub root_path: &'a Path,
    pub plans: &'a [ResearchPlanRevision],
    pub hypotheses: &'a [ResearchHypothesis],
    pub runs: &'a [RunRecord],
    pub artifacts: &'a [Artifact],
    pub comparisons: &'a [ComparisonResult],
    pub passports: &'a [ReproducibilityPassport],
    pub annotations: &'a [HumanAnnotation],
    pub locale: &'a str,
    pub report_state: &'a str,
}

struct PublicTables {
    tables: Vec<ParsedTable>,
    /// Paths of public tables that could not be parsed, listed so none goes missing silently.
    unreadable: Vec<String>,
    excluded_restricted: usize,
}

fn collect_public_tables(root_path: &Path, artifacts: &[Artifact]) -> PublicTables {
    let mut tables = Vec::new();
    let mut unreadable = Vec::new();
    let mut excluded_restricted = 0usize;
    for a in artifacts {
        if a.sensitivity == ArtifactSensitivity::RestrictedConfidential {
            excluded_restricted += 1;
            continue;
        }
        if a.artifact_type != "csv_table" {
            continue;
        }
        match parse_csv_evidence(root_path, a, false) {
            Ok(parsed) => tables.push(parsed),
            Err(_) => unreadable.push(a.relative_path.clone()),
        }
    }
    PublicTables {
        tables,
        unreadable,
        excluded_restricted,
    }
}

fn unreadable_table_note(path: &str, rtl: bool) -> String {
    if rtl {
        format!("تعذّرت قراءة الجدول {path}، ولذلك لم يُدرج في هذا المستند.")
    } else {
        format!("Table {path} could not be read and is not included in this document.")
    }
}

/// Picks the Arabic or the English wording of a fixed label.
fn tr(rtl: bool, en: &str, ar: &str) -> String {
    if rtl { ar } else { en }.to_string()
}

fn health_label(health: &WorkspaceHealth, rtl: bool) -> String {
    let ar = match health {
        WorkspaceHealth::Ready => "سليمة",
        WorkspaceHealth::Hold => "تغيّرت ملفاتها",
        WorkspaceHealth::Incomplete => "غير مكتملة",
    };
    tr(rtl, &format!("{health:?}"), ar)
}

fn process_label(status: &ProcessStatus, rtl: bool) -> String {
    let ar = match status {
        ProcessStatus::Queued => "في الانتظار",
        ProcessStatus::Starting => "يبدأ الآن",
        ProcessStatus::Running => "يعمل الآن",
        ProcessStatus::FinishedProcess => "انتهى التشغيل",
        ProcessStatus::Interrupted => "انقطع",
        ProcessStatus::Cancelled => "أُلغي",
        ProcessStatus::Error => "توقف بخطأ",
        ProcessStatus::UnknownRecoveryRequired => "يحتاج إلى فحص",
    };
    tr(rtl, &format!("{status:?}"), ar)
}

fn scientific_label(status: &ScientificStatus, rtl: bool) -> String {
    let ar = match status {
        ScientificStatus::Verified => "مؤكَّد",
        ScientificStatus::ReviewRequired => "ينتظر المراجعة",
        ScientificStatus::Inadmissible => "غير مقبول",
        ScientificStatus::NotRun => "لم يعمل بعد",
        ScientificStatus::Unknown => "غير معروف",
        ScientificStatus::Disabled => "غير متاح",
    };
    tr(rtl, &format!("{status:?}"), ar)
}

fn comparability_label(category: &ComparabilityCategory, rtl: bool) -> String {
    let ar = match category {
        ComparabilityCategory::DirectlyComparable => "المصدران قابلان للمقارنة",
        ComparabilityCategory::DescriptiveSideBySideDifferentEstimands => {
            "كميتان مختلفتان، عرض متجاور فقط"
        }
        ComparabilityCategory::UnknownOrInsufficientMetadata => "المعلومات لا تكفي للمقارنة",
    };
    tr(rtl, &format!("{category:?}"), ar)
}

/// Arabic for the codes the core itself writes. A code it does not know stays as written.
fn code_label(code: &str, rtl: bool) -> String {
    let ar = match code {
        "draft" => "مسودة",
        "reviewed" => "تمت مراجعته",
        "exported" => "نسخة مُصدَّرة",
        "evidence_linked" => "مرتبطة بنتائج",
        "review_required" => "تنتظر المراجعة",
        "incomplete" => "غير مكتملة",
        "planned" => "مخطَّط لها",
        "imported_historical" => "نتيجة سابقة",
        "run_orchestrator" => "شُغّل من البرنامج",
        "adapter_manifest" => "سجل الدراسة",
        "invited_people" => "من دُعوا إلى المشاركة",
        "eligible_people" => "المؤهلون للمشاركة",
        "participating_people" => "المشاركون في الدراسة",
        "retest_people" => "من أجابوا مرتين",
        "total_cohorts" => "الدفعات",
        "eligible_students" => "الطلاب المؤهلون",
        "participating_students" => "الطلاب المشاركون",
        "hospitals" => "المستشفيات",
        "respondents" => "المشاركون",
        other => other,
    };
    tr(rtl, code, ar)
}

/// Arabic for the warnings of the bundled studies. Any other warning is quoted as the study wrote
/// it, closed with a left-to-right mark so its last full stop stays at the end of the sentence.
fn warning_label(warning: &str, rtl: bool) -> String {
    if !rtl {
        return warning.to_string();
    }
    let ar = match warning {
        "Evening calm changed between the two answers of the same people." => "تغيّر هدوء المساء بين إجابتي الأشخاص أنفسهم",
        "Planned factor model inadmissible (Heywood case on a sharing item). Preserved verbatim." => "ظهر تباين سالب في أحد البنود، فلا يصح اعتماد النموذج",
        "Technical screen passed; academic measurement review pending." => "اجتازت الفحص التقني، ولم تُراجَع علميًا بعد",
        "Partial run: 3 of 5 batches of repeated samples are finished." => "النتائج ناقصة: اكتملت 3 دفعات من 5 في إعادة المعاينة",
        "Historical synthetic demo comparison output; the main model itself remains gated." => "نتيجة تجريبية سابقة للمقارنة. التشغيل الفعلي لا يزال متوقفًا",
        "External SPSS regression reference table." => "جدول مرجعي من برنامج SPSS",
        "External SmartPLS composite path reference (different estimand than OLS)." => "جدول مرجعي من برنامج SmartPLS، ويقيس كمية مختلفة عن الانحدار",
        "Restricted confidential artifact — hidden by default." => "ملف سري مخفي",
        "Aggregate fictional regression awaiting human review." => "نتائج تجريبية تنتظر المراجعة",
        "Missingness on SHIFT_HRS exceeds 5% in fictional fixture." => "القيم المفقودة في ساعات المناوبة أكثر من 5%",
        "Synthetic generic adapter output; review required." => "نتائج تجريبية تنتظر المراجعة",
        "Checkpoint binary placeholder recorded by SHA256 only." => "ملف نقطة حفظ، نسجّل بصمته فقط.",
        "Restricted artifact hidden by default; excluded from standard reports and archives." => "ملف سري مخفي، ولا يدخل في التقارير.",
        other => return format!("{other}\u{200e}"),
    };
    ar.to_string()
}

fn warnings_text(warnings: &[String], rtl: bool) -> String {
    if warnings.is_empty() {
        return tr(rtl, "none", "لا يوجد");
    }
    warnings
        .iter()
        .map(|w| warning_label(w, rtl))
        .collect::<Vec<_>>()
        .join(if rtl { "؛ " } else { "; " })
}

fn table_note(tbl: &ParsedTable, shown: usize, rtl: bool) -> String {
    let sha = &tbl.sha256[..tbl.sha256.len().min(16)];
    let total = tbl.total_rows;
    if rtl {
        format!("ملاحظة: بصمة الملف المصدر (SHA256): {sha}. الصفوف المعروضة: {shown} من {total}. القيم المفقودة مكتوبة NA كما هي، ولا تُستبدل بصفر.")
    } else {
        format!("Note. Source SHA256: {sha}. Rows shown: {shown} of {total}. Missing values preserved verbatim as NA (never zero).")
    }
}

fn study_line(input: &DocxInput<'_>, rtl: bool) -> String {
    let ws = input.workspace;
    let freeze = ws
        .freeze_id
        .clone()
        .unwrap_or_else(|| tr(rtl, "unspecified", "غير محددة"));
    let health = health_label(&ws.health, rtl);
    let state = code_label(input.report_state, rtl);
    if rtl {
        format!(
            "رمز الدراسة: {} | نوع الدراسة: {} v{} | النسخة المثبّتة: {freeze} | ملفات الدراسة: {health} | حالة التقرير: {state}",
            ws.study_id, ws.adapter_id, ws.adapter_version
        )
    } else {
        format!(
            "Study ID: {} | Adapter: {} v{} | Freeze ID: {freeze} | Health: {health} | State: {state}",
            ws.study_id, ws.adapter_id, ws.adapter_version
        )
    }
}

pub(crate) fn w_p(text: &str, style: &str, rtl: bool, italic: bool, bold: bool) -> String {
    let mut letters = String::new();
    if bold {
        letters.push_str("<w:b/><w:bCs/>");
    }
    if italic {
        letters.push_str("<w:i/><w:iCs/>");
    }
    w_line(text, style, rtl, "", &letters)
}

/// Words of a run. The hyphen in the number of a table is one at which Word ends no line.
fn w_words(line: &str) -> String {
    let words = |text: &str| format!(r#"<w:t xml:space="preserve">{}</w:t>"#, xml_escape(text));
    if line.is_empty() {
        return words(line);
    }
    (chapter_numbers(line).into_iter())
        .map(|(part, number)| match part.split_once('-') {
            Some((chapter, table)) if number => {
                format!("{}<w:noBreakHyphen/>{}", words(chapter), words(table))
            }
            _ => words(part),
        })
        .collect()
}

/// A paragraph with its own place and letters. In a line from the right, each English part is a run
/// of its own: Word turns the brackets of "(Sig.)" round when they stand in an Arabic run.
pub(crate) fn w_line(text: &str, style: &str, rtl: bool, place: &str, letters: &str) -> String {
    let bidi = if rtl { "<w:bidi/>" } else { "" };
    let p_style = if style.is_empty() {
        String::new()
    } else {
        format!(r#"<w:pStyle w:val="{style}"/>"#)
    };
    let run = |text: &str, right: bool| {
        let mark = if right { "<w:rtl/>" } else { "" };
        let rpr = match letters.len() + mark.len() {
            0 => String::new(),
            _ => format!("<w:rPr>{letters}{mark}</w:rPr>"),
        };
        let lines: Vec<_> = text.split('\n').map(w_words).collect();
        format!("<w:r>{rpr}{}</w:r>", lines.join("<w:br/>"))
    };
    let runs: String = if rtl {
        (marked(text).iter())
            .map(|(part, left)| match left {
                true => run(part, false),
                false => run(part, true),
            })
            .collect()
    } else {
        run(&with_numbers_kept(text), false)
    };
    format!("<w:p><w:pPr>{p_style}{bidi}{place}</w:pPr>{runs}</w:p>")
}

/// APA 7 OpenXML table: top rule, header bottom rule, table bottom rule, ZERO vertical rules.
fn w_apa_table(headers: &[String], rows: &[Vec<String>], rtl: bool) -> String {
    if headers.is_empty() {
        return String::new();
    }
    let bidi_tbl = if rtl { "<w:bidiVisual/>" } else { "" };
    let mut xml = String::new();
    let _ = write!(
        xml,
        r#"<w:tbl><w:tblPr>{bidi_tbl}<w:tblW w:w="5000" w:type="pct"/><w:tblBorders>
        <w:top w:val="single" w:sz="8" w:space="0" w:color="1F2933"/>
        <w:left w:val="none"/>
        <w:bottom w:val="single" w:sz="8" w:space="0" w:color="1F2933"/>
        <w:right w:val="none"/>
        <w:insideH w:val="none"/><w:insideV w:val="none"/>
        </w:tblBorders></w:tblPr><w:tblGrid>"#
    );
    // Even columns across the A4 text width; Word requires the grid to be present.
    // A table with many columns gets smaller letters and more room for the names of its rows.
    let (style, first) = if headers.len() > 7 {
        ("DenseTable", 1600)
    } else {
        ("", 9026 / headers.len())
    };
    let column_width = (9026 - first) / (headers.len() - 1).max(1);
    for i in 0..headers.len() {
        let width = if i == 0 { first } else { column_width };
        let _ = write!(xml, r#"<w:gridCol w:w="{width}"/>"#);
    }
    xml.push_str("</w:tblGrid><w:tr>");
    for h in headers {
        let _ = write!(
            xml,
            r#"<w:tc><w:tcPr><w:tcBorders>
            <w:top w:val="single" w:sz="8" w:space="0" w:color="1F2933"/>
            <w:left w:val="none"/>
            <w:bottom w:val="single" w:sz="6" w:space="0" w:color="1F2933"/>
            <w:right w:val="none"/>
            </w:tcBorders></w:tcPr>{}</w:tc>"#,
            w_p(h, style, rtl, false, true)
        );
    }
    xml.push_str("</w:tr>");
    for row in rows {
        xml.push_str("<w:tr>");
        for cell in row {
            let _ = write!(
                xml,
                r#"<w:tc><w:tcPr><w:tcBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/></w:tcBorders></w:tcPr>{}</w:tc>"#,
                w_p(cell, style, rtl, false, false)
            );
        }
        xml.push_str("</w:tr>");
    }
    xml.push_str("</w:tbl>");
    xml
}

/// Keeps a table of up to this many rows on one page, with its title. A longer one may be cut.
const ROWS_ON_ONE_PAGE: usize = 15;

/// `on`: the rows that belong to the row before them stay with it in a longer table too.
fn stay_together(table: String, on: &[bool]) -> String {
    let Some(last) = table.rfind("<w:tr>") else {
        return table;
    };
    if on.len() > ROWS_ON_ONE_PAGE {
        let heads = table.matches("<w:tr>").count() - on.len();
        let mut kept = String::with_capacity(table.len() + on.len() * 200);
        for (i, row) in table.split("<w:tr>").enumerate() {
            if i > 0 {
                kept.push_str("<w:tr>");
            }
            // The first piece stands before all rows.
            match i
                .checked_sub(heads)
                .is_some_and(|next| on.get(next) == Some(&true))
            {
                true => kept.push_str(&kept_with_next(row)),
                false => kept.push_str(row),
            }
        }
        return kept;
    }
    // The place of `keepNext` is right after the style, which every cell of a table has. Text is
    // escaped before it gets here, so these tags are never part of a cell's words.
    let (before, after) = table.split_at(last);
    kept_with_next(before) + after
}

/// The rows of a table, each on the page of the row after it.
fn kept_with_next(rows: &str) -> String {
    let mut kept = String::with_capacity(rows.len() * 2);
    for (i, part) in rows.split("<w:pStyle ").enumerate() {
        if i == 0 {
            kept.push_str(part);
            continue;
        }
        let (style, rest) = part.split_once("/>").unwrap_or((part, ""));
        let _ = write!(kept, "<w:pStyle {style}/><w:keepNext/>{rest}");
    }
    kept
}

/// Generates a deterministic, valid OpenXML Word (.docx) archive using pure Rust (`zip 2.6`).
/// Returns `(bytes, included_table_count, excluded_restricted_count)`.
pub fn generate_apa_docx_bytes(input: &DocxInput<'_>) -> Result<(Vec<u8>, usize, usize), String> {
    let rtl = input.locale.eq_ignore_ascii_case("ar");
    let PublicTables {
        tables: pub_tables,
        unreadable,
        excluded_restricted,
    } = collect_public_tables(input.root_path, input.artifacts);

    let mut body = String::new();
    let title = if rtl {
        input
            .workspace
            .title_ar
            .as_deref()
            .unwrap_or(&input.workspace.title)
    } else {
        &input.workspace.title
    };
    body.push_str(&w_p(title, "Heading1", rtl, false, true));
    let subtitle = if rtl {
        "ملخص الأدلة الأكاديمية الموثّقة — Thesis Studio (جداول APA 7، مجمّعة فقط)"
    } else {
        "Thesis Studio Evidence Summary — APA 7 Aggregate Tables (Non-Sensitive Only)"
    };
    body.push_str(&w_p(subtitle, "Subtitle", rtl, true, false));
    body.push_str(&w_p(&study_line(input, rtl), "", rtl, false, false));
    let conf_msg = if rtl {
        format!("تنبيه السرية: يشتمل هذا المستند على جداول مجمّعة غير حساسة فقط. تم استبعاد {excluded_restricted} ملف/ملفات مقيّدة وجميع البيانات الخام وملفات RDS.")
    } else {
        format!("CONFIDENTIALITY NOTICE: Aggregate non-sensitive evidence only. {excluded_restricted} restricted artifact(s), raw data, and RDS binaries are unconditionally excluded.")
    };
    body.push_str(&w_p(&conf_msg, "", rtl, true, false));

    // Table 1: Expected vs Observed counts
    body.push_str(&w_p(
        if rtl { "الجدول 1" } else { "Table 1" },
        "",
        rtl,
        false,
        true,
    ));
    body.push_str(&w_p(
        if rtl {
            "ملخص الأعداد الوصفية (المتوقع مقابل الفعلي)"
        } else {
            "Expected vs. Observed Study Metadata Counts"
        },
        "",
        rtl,
        true,
        false,
    ));
    let count_rows: Vec<Vec<String>> = input
        .workspace
        .expected_counts
        .iter()
        .map(|(k, exp)| {
            let obs = input
                .workspace
                .observed_counts
                .get(k)
                .map(|v| v.to_string())
                .unwrap_or_else(|| "NA".into());
            vec![code_label(k, rtl), exp.to_string(), obs]
        })
        .collect();
    if !count_rows.is_empty() {
        body.push_str(&w_apa_table(
            &[
                tr(rtl, "Metric", "البيان"),
                tr(rtl, "Expected", "المتوقع"),
                tr(rtl, "Observed", "الفعلي"),
            ],
            &count_rows,
            rtl,
        ));
    }

    // Section 2: Plan & Hypotheses
    body.push_str(&w_p(
        if rtl {
            "2. مراجعات خطة البحث والفرضيات"
        } else {
            "2. Research Plan Revisions & Hypotheses"
        },
        "Heading2",
        rtl,
        false,
        true,
    ));
    for p in input.plans {
        body.push_str(&w_p(
            &format!("{} — {} ({})", p.version_label, p.title, p.source_ref),
            "",
            rtl,
            false,
            false,
        ));
    }
    for h in input.hypotheses {
        let stmt = if rtl {
            h.statement_ar.as_deref().unwrap_or(&h.statement)
        } else {
            &h.statement
        };
        body.push_str(&w_p(
            &format!(
                "{} [{}]: {} ({})",
                h.code,
                code_label(&h.status_label, rtl),
                stmt,
                h.source_ref
            ),
            "",
            rtl,
            false,
            false,
        ));
    }

    // Section 3: Execution History
    body.push_str(&w_p(
        if rtl {
            "3. سجل التنفيذ والحالة العلمية (جميع النتائج محفوظة)"
        } else {
            "3. Execution History & Scientific Status (All Outcomes Preserved)"
        },
        "Heading2",
        rtl,
        false,
        true,
    ));
    let run_rows: Vec<Vec<String>> = input
        .runs
        .iter()
        .map(|r| {
            vec![
                r.analysis_id.clone(),
                code_label(&r.origin, rtl),
                process_label(&r.process_status, rtl),
                scientific_label(&r.scientific_status, rtl),
                warnings_text(&r.warnings, rtl),
            ]
        })
        .collect();
    body.push_str(&w_apa_table(
        &[
            tr(rtl, "Analysis", "التحليل"),
            tr(rtl, "Origin", "المصدر"),
            tr(rtl, "Process", "التشغيل"),
            tr(rtl, "Scientific Status", "حالة النتيجة"),
            tr(rtl, "Warnings", "التحذيرات"),
        ],
        &run_rows,
        rtl,
    ));

    // Section 4: Aggregate CSV tables
    body.push_str(&w_p(
        if rtl {
            "4. جداول النتائج الإحصائية المجمّعة (APA 7)"
        } else {
            "4. Aggregate Statistical Evidence Tables (APA 7)"
        },
        "Heading2",
        rtl,
        false,
        true,
    ));
    for (idx, tbl) in pub_tables.iter().enumerate() {
        let tnum = idx + 2;
        body.push_str(&w_p(
            &format!("{} {tnum}", if rtl { "الجدول" } else { "Table" }),
            "",
            rtl,
            false,
            true,
        ));
        body.push_str(&w_p(
            &format!(
                "{} ({})",
                tbl.relative_path,
                tbl.schema_kind.replace('_', " ")
            ),
            "",
            false,
            true,
            false,
        ));
        let preview_rows: Vec<Vec<String>> = tbl
            .rows
            .iter()
            .take(40)
            .map(|r| {
                r.iter()
                    .map(|c| if c.is_na { "NA".into() } else { c.raw.clone() })
                    .collect()
            })
            .collect();
        body.push_str(&w_apa_table(&tbl.headers, &preview_rows, false));
        let note = table_note(tbl, preview_rows.len(), rtl);
        body.push_str(&w_p(&note, "", rtl, true, false));
    }
    for path in &unreadable {
        body.push_str(&w_p(
            &unreadable_table_note(path, rtl),
            "",
            rtl,
            true,
            false,
        ));
    }

    // Section 5: Comparisons
    if !input.comparisons.is_empty() {
        body.push_str(&w_p(
            if rtl {
                "5. سجلات المطابقة والمقارنة"
            } else {
                "5. Reconciliation & Comparison Records"
            },
            "Heading2",
            rtl,
            false,
            true,
        ));
        for c in input.comparisons {
            body.push_str(&w_p(
                &format!(
                    "{} [{}]: {} {} {} — {}",
                    c.id,
                    comparability_label(&c.category, rtl),
                    c.left_source,
                    tr(rtl, "vs", "مقابل"),
                    c.right_source,
                    c.purpose
                ),
                "",
                rtl,
                false,
                false,
            ));
            for lim in &c.limitations {
                body.push_str(&w_p(
                    &format!("{}: {lim}", tr(rtl, "Limitation", "قيد")),
                    "",
                    rtl,
                    true,
                    false,
                ));
            }
        }
    }

    // Section 6: Passports
    body.push_str(&w_p(
        if rtl {
            "6. جوازات قابلية إعادة الإنتاج وملخص البيئة"
        } else {
            "6. Reproducibility Passports & Environment Summary"
        },
        "Heading2",
        rtl,
        false,
        true,
    ));
    let pass_rows: Vec<Vec<String>> = input
        .passports
        .iter()
        .map(|p| {
            vec![
                p.analysis_id.clone(),
                code_label(&p.origin, rtl),
                p.r_version
                    .clone()
                    .unwrap_or_else(|| tr(rtl, "UNKNOWN", "غير معروف")),
                p.renv_lock_sha256
                    .as_deref()
                    .map(|s| s[..s.len().min(12)].to_string())
                    .unwrap_or_else(|| tr(rtl, "none", "لا يوجد")),
                p.passport_sha256[..p.passport_sha256.len().min(12)].to_string(),
            ]
        })
        .collect();
    if !pass_rows.is_empty() {
        body.push_str(&w_apa_table(
            &[
                tr(rtl, "Analysis", "التحليل"),
                tr(rtl, "Origin", "المصدر"),
                tr(rtl, "R Version", "إصدار R"),
                tr(rtl, "renv.lock SHA", "بصمة renv.lock"),
                tr(rtl, "Passport SHA", "بصمة السجل"),
            ],
            &pass_rows,
            rtl,
        ));
    }

    // Section 7: Human Annotations
    body.push_str(&w_p(
        if rtl {
            "7. التعليقات البشرية (مفصولة عن الأدلة الخام)"
        } else {
            "7. Human-Authored Annotations (Separate From Raw Evidence)"
        },
        "Heading2",
        rtl,
        false,
        true,
    ));
    if input.annotations.is_empty() {
        body.push_str(&w_p(
            if rtl {
                "لا توجد تعليقات بشرية مسجّلة."
            } else {
                "No human annotations recorded."
            },
            "",
            rtl,
            true,
            false,
        ));
    } else {
        for ann in input.annotations {
            body.push_str(&w_p(
                &format!("{} ({}): {}", ann.author_label, ann.created_at, ann.body),
                "",
                rtl,
                false,
                false,
            ));
        }
    }

    // Section 8: Methodological Qualifications
    body.push_str(&w_p(
        if rtl {
            "8. التحفظات والقيود المنهجية"
        } else {
            "8. Methodological Qualifications & Limitations"
        },
        "Heading2",
        rtl,
        false,
        true,
    ));
    body.push_str(&w_p(
        if rtl {
            "لا يقوم Thesis Studio بإعادة تقدير النماذج الإحصائية أو اختيار الفرضيات حسب قيمة p أو إخفاء النتائج غير المقبولة أو غير المنفّذة. رمز الخروج 0 لا يعني التحقق العلمي تلقائيًا."
        } else {
            "Thesis Studio never re-estimates statistical models, selects hypotheses by p-value, or hides failed, inadmissible, or NOT_RUN outcomes. Process exit code 0 never implies scientific verification."
        },
        "",
        rtl,
        false,
        false,
    ));

    Ok((
        package_docx(&body, &[], APP_STYLES)?,
        pub_tables.len(),
        excluded_restricted,
    ))
}

/// The paragraph styles of the app's own look.
const APP_STYLES: &str = r#"  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:pPr><w:spacing w:after="100" w:line="276" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:pPr><w:spacing w:before="120" w:after="120"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="1F2933"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:pPr><w:spacing w:before="200" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="1E4B6E"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:bCs/><w:color w:val="1F2933"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="TableTitle">
    <w:name w:val="caption"/>
    <w:pPr><w:keepNext/><w:spacing w:before="160" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:bCs/><w:color w:val="1E4B6E"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Note">
    <w:name w:val="Table Note"/>
    <w:pPr><w:spacing w:after="80" w:line="240" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:color w:val="52606D"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="DenseTable">
    <w:name w:val="Dense Table"/>
    <w:pPr><w:spacing w:after="60" w:line="240" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Subtitle">
    <w:name w:val="Subtitle"/>
    <w:pPr><w:spacing w:after="160"/></w:pPr>
    <w:rPr><w:i/><w:color w:val="52606D"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>
  </w:style>
"#;

/// Code reads from left to right in every look.
const CODE_STYLE: &str = r#"  <w:style w:type="paragraph" w:styleId="Code">
    <w:name w:val="Code"/>
    <w:pPr><w:spacing w:after="120" w:line="240" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/><w:sz w:val="15"/><w:szCs w:val="15"/></w:rPr>
  </w:style>
"#;

/// The number of the page, in the middle.
const FOOTER: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>"#;

/// Wraps document body XML in a complete .docx package.
fn package_docx(body: &str, plots: &[Plot], styles: &str) -> Result<Vec<u8>, String> {
    let document_xml = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    {body}
    <w:sectPr>
      <w:footerReference xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" w:type="default" r:id="rId2"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>"#
    );

    let content_types = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="svg" ContentType="image/svg+xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>"#;

    let rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"#;

    let plot_rels: String = plots
        .iter()
        .zip(1..)
        .flat_map(|(plot, n)| plot.parts().map(move |(ext, _)| (ext, n)))
        .map(|(ext, n)| format!(r#"<Relationship Id="{}{n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image{n}.{ext}"/>"#, if ext == "svg" { "lines" } else { "plot" }))
        .collect();
    let doc_rels = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>{plot_rels}
</Relationships>"#
    );

    let styles_xml = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:lang w:val="en-US" w:eastAsia="en-US" w:bidi="ar-EG"/></w:rPr></w:rPrDefault></w:docDefaults>
{styles}{CODE_STYLE}</w:styles>"#
    );

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut cursor);
        let opts = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .last_modified_time(DateTime::default());
        for (name, data) in [
            ("[Content_Types].xml", content_types),
            ("_rels/.rels", rels),
            ("word/_rels/document.xml.rels", doc_rels.as_str()),
            ("word/styles.xml", styles_xml.as_str()),
            ("word/footer1.xml", FOOTER),
            ("word/document.xml", document_xml.as_str()),
        ] {
            zip.start_file(name, opts)
                .map_err(|e| format!("ZIP write error on {name}: {e}"))?;
            zip.write_all(data.as_bytes())
                .map_err(|e| format!("ZIP payload error on {name}: {e}"))?;
        }
        for (n, plot) in plots.iter().enumerate() {
            for (ext, bytes) in plot.parts() {
                let name = format!("word/media/image{}.{ext}", n + 1);
                zip.start_file(&name, opts)
                    .and_then(|()| Ok(zip.write_all(bytes)?))
                    .map_err(|e| format!("ZIP write error on {name}: {e}"))?;
            }
        }
        zip.finish().map_err(|e| format!("ZIP finish error: {e}"))?;
    }
    Ok(cursor.into_inner())
}

/// One result of "Analyse my data", already translated and formatted by the screen, so that the
/// Word file says exactly what the person saw.
#[derive(Debug, Clone, Default, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SimpleDoc {
    pub locale: String,
    pub title: String,
    pub paragraphs: Vec<String>,
    pub tables: Vec<SimpleTable>,
    pub footnotes: Vec<String>,
    /// What a script showed, in its own order. Stands after the tables.
    #[serde(default)]
    pub blocks: Vec<SimpleBlock>,
    /// The drawings of the result. They stand between its sentences and its tables, as on the screen.
    #[serde(default)]
    pub pictures: Vec<Picture>,
    /// The first sentence answers the question, so it stands out.
    #[serde(default)]
    pub answer: bool,
    /// The title in two lines, for the top of the page in a browser.
    #[serde(default)]
    pub heading: Option<Heading>,
    /// The file, the number of people and the day, for the top of the page in a browser.
    #[serde(default)]
    pub facts: Vec<(String, String)>,
    /// Where the sentences stand in the page for a browser, when they do not come first.
    #[serde(default)]
    pub explained: Option<Spot>,
    /// What to cite, for the end of that page.
    #[serde(default)]
    pub sources: Vec<String>,
}

/// What was done, and what it is about.
#[derive(Debug, Clone, serde::Deserialize)]
pub struct Heading {
    pub name: String,
    pub about: String,
}

/// Where a table or a drawing stands in the page for a browser: the part, the card and its tab.
#[derive(Debug, Clone, serde::Deserialize)]
pub struct Spot {
    pub part: String,
    pub card: String,
    /// The English name of the card in an Arabic report.
    #[serde(default)]
    pub term: Option<String>,
    /// What has no tab in a card with tabs stands under them, always in sight.
    #[serde(default)]
    pub tab: String,
    pub at: i64,
}

/// What is special about a number in the page for a browser: a p-value below 0.05; one that is not,
/// where it is about a relationship; a number as wished; and one below or above its usual guide.
#[derive(Debug, Clone, Copy, PartialEq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mark {
    Clear,
    Unclear,
    Good,
    Low,
    High,
}

impl SimpleDoc {
    /// Whether this footnote is the last line, which says where the numbers come from.
    pub(crate) fn is_source(&self, note: usize) -> bool {
        note > 0
            && note + 1 == self.footnotes.len()
            && self.footnotes[note].contains("Thesis Studio")
    }
}

/// A drawing as a PNG in base64, with the size it has on the screen.
#[derive(Debug, Clone, Default, serde::Deserialize)]
pub struct Picture {
    pub data: String,
    /// The same drawing as an SVG with its words in it, where the page could make one.
    #[serde(default)]
    pub svg: Option<String>,
    pub width: f64,
    pub height: f64,
    /// May have two lines, as the title of a table.
    pub title: String,
    /// How to read it.
    #[serde(default)]
    pub reading: Vec<String>,
    #[serde(default)]
    pub place: Option<Spot>,
}

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum SimpleBlock {
    Text {
        text: String,
        #[serde(default)]
        tone: Tone,
    },
    /// A heading inside a chapter: 2 or 3.
    Heading {
        level: u8,
        text: String,
    },
    /// Read from left to right in letters of equal width: code, or what R printed.
    Code {
        text: String,
    },
    Table(SimpleTable),
    /// A PNG in base64.
    Image {
        data: String,
        alt: String,
    },
    /// A published source: always English, with the part between two asterisks in italics.
    Source {
        text: String,
    },
    Bars(Bars),
    Picture(Picture),
}

/// Lengths beside one another, drawn from zero to `max`.
#[derive(Debug, Clone, serde::Deserialize)]
pub struct Bars {
    pub caption: String,
    pub max: f64,
    pub bars: Vec<Bar>,
}

#[derive(Debug, Clone, serde::Deserialize)]
pub struct Bar {
    pub name: String,
    pub value: f64,
    pub text: String,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tone {
    #[default]
    Plain,
    /// A decision, which stands out.
    Strong,
    Note,
}

/// A decoded PNG and its size in pixels. `lines`: the same drawing as an SVG, with the shapes of its letters.
pub(crate) struct Plot {
    pub png: Vec<u8>,
    pub lines: Option<String>,
    pub width: f64,
    pub height: f64,
}

impl Plot {
    pub fn read(base64: &str) -> Option<Plot> {
        use base64::Engine;
        let png = base64::engine::general_purpose::STANDARD
            .decode(base64)
            .ok()?;
        if !png.starts_with(b"\x89PNG\r\n\x1a\n") {
            return None;
        }
        let side = |at: usize| Some(u32::from_be_bytes(png.get(at..at + 4)?.try_into().ok()?));
        let (width, height) = (f64::from(side(16)?), f64::from(side(20)?));
        (width > 0.0 && height > 0.0).then_some(Plot {
            png,
            lines: None,
            width,
            height,
        })
    }

    /// A drawing keeps its size on the screen, though it has more dots than that.
    pub fn of(picture: &Picture) -> Option<Plot> {
        let sharp = Plot::read(&picture.data)?;
        let usable = |side: f64| side.is_finite() && side >= 1.0;
        (usable(picture.width) && usable(picture.height)).then_some(Plot {
            width: picture.width,
            height: picture.height,
            lines: picture.svg.as_deref().and_then(crate::drawing::outlines),
            ..sharp
        })
    }

    /// The files of a picture: dots for programs that read nothing else, and lines.
    pub fn parts(&self) -> impl Iterator<Item = (&'static str, &[u8])> {
        let lines = self.lines.as_deref().map(|l| ("svg", l.as_bytes()));
        std::iter::once(("png", self.png.as_slice())).chain(lines)
    }

    /// What names both files in a document. Office of 2016 and later shows the lines, and others the dots.
    pub fn blip(&self, plot: &str, lines: &str) -> String {
        let more = self.lines.as_ref().map_or(String::new(), |_| {
            format!(
                r#"<a:extLst><a:ext uri="{{96DAC541-7B7A-43D3-8B79-37D633B846F1}}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="{lines}"/></a:ext></a:extLst>"#
            )
        });
        format!(
            r#"<a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="{plot}">{more}</a:blip>"#
        )
    }

    /// The size that keeps its shape inside a box, without making it larger.
    pub fn fit(&self, width: f64, height: f64) -> (f64, f64) {
        let scale = (width / self.width).min(height / self.height).min(1.0);
        (self.width * scale, self.height * scale)
    }
}

#[derive(Debug, Clone, Default, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SimpleTable {
    /// Follows the direction of the document, inside `blocks`. The other tables there are R's own.
    #[serde(default)]
    pub own: bool,
    /// May have two lines: the number of the table, and its name.
    pub title: String,
    /// The English name in brackets inside an Arabic title, which gets a line of its own.
    #[serde(default)]
    pub term: Option<String>,
    pub headers: Vec<String>,
    /// The same headings, where some of them share one above them.
    #[serde(default)]
    pub heads: Vec<Head>,
    pub rows: Vec<Vec<String>>,
    /// The full number behind each cell after the row's name; none where the cell is text.
    #[serde(default)]
    pub numbers: Vec<Vec<Option<f64>>>,
    #[serde(default)]
    pub place: Option<Spot>,
    /// What this table is about, where several of one kind are about different things.
    #[serde(default)]
    pub about: Option<String>,
    /// As `numbers`.
    #[serde(default)]
    pub marks: Vec<Vec<Option<Mark>>>,
    /// What the marks mean.
    #[serde(default)]
    pub legend: String,
    /// Words right under the table: what its numbered columns stand for.
    #[serde(default)]
    pub note: String,
    /// A matrix of many small numbers, drawn lightly.
    #[serde(default)]
    pub grid: bool,
}

impl SimpleTable {
    /// The title without its English name.
    pub(crate) fn name(&self) -> String {
        match &self.term {
            Some(term) => self.title.replacen(&format!(" ({term})"), "", 1),
            None => self.title.clone(),
        }
    }
}

/// From this many results on, a file starts with a list of them.
const MANY: usize = 4;

/// The heading of the list of results, and whether it is read from the right.
pub(crate) fn contents(docs: &[SimpleDoc]) -> Option<(&'static str, bool)> {
    let rtl = docs.first()?.locale.eq_ignore_ascii_case("ar");
    (docs.len() >= MANY).then_some((
        if rtl {
            "المحتويات"
        } else {
            "Contents"
        },
        rtl,
    ))
}

pub fn simple_docx(docs: &[SimpleDoc], look: &Look) -> Result<Vec<u8>, String> {
    let mut plots = Vec::new();
    let mut body =
        contents(docs).map_or_else(String::new, |(name, rtl)| w_contents(name, docs, rtl));
    let listed = !body.is_empty();
    for (n, doc) in docs.iter().enumerate() {
        let own = simple_body(doc, &mut plots, look);
        body.push_str(&match listed {
            true => around(
                &own,
                &format!(r#"<w:bookmarkStart w:id="{n}" w:name="_Toc{n}"/>"#),
                &format!(r#"<w:bookmarkEnd w:id="{n}"/>"#),
            ),
            false => own,
        });
    }
    package_docx(&body, &plots, &look.word_styles())
}

/// Puts something before and after the words of the first paragraph.
fn around(xml: &str, before: &str, after: &str) -> String {
    let words = xml.replacen("</w:pPr>", &format!("</w:pPr>{before}"), 1);
    words.replacen("</w:p>", &format!("{after}</w:p>"), 1)
}

/// A table of contents that Word knows as its own: each name leads to its result, and "Update
/// field" adds the numbers of the pages. The results start on the next page.
fn w_contents(name: &str, docs: &[SimpleDoc], rtl: bool) -> String {
    const FIELD: &str = r#"<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \o "1-1" \h \z \u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>"#;
    let mut xml = w_line(name, "Contents", rtl, "", "");
    for (n, doc) in docs.iter().enumerate() {
        let link = format!(r#"<w:hyperlink w:anchor="_Toc{n}" w:history="1">"#);
        let start = if n == 0 { FIELD } else { "" };
        xml.push_str(&around(
            &w_p(&doc.title, "TOC1", rtl, false, false),
            &format!("{start}{link}"),
            "</w:hyperlink>",
        ));
    }
    xml + r#"<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r><w:r><w:br w:type="page"/></w:r></w:p>"#
}

fn w_code(text: &str) -> String {
    let lines: Vec<_> = text
        .split('\n')
        .map(|line| {
            format!(
                r#"<w:t xml:space="preserve">{}</w:t>"#,
                xml_escape(line.trim_end_matches('\r'))
            )
        })
        .collect();
    format!(
        r#"<w:p><w:pPr><w:pStyle w:val="Code"/></w:pPr><w:r>{}</w:r></w:p>"#,
        lines.join("<w:br/>")
    )
}

/// One entry of a list of references, with its second line further in.
fn w_source(text: &str) -> String {
    let runs: String = (text.split('*').enumerate())
        .filter(|(_, part)| !part.is_empty())
        .map(|(i, part)| {
            let italic = if i % 2 == 1 {
                "<w:rPr><w:i/><w:iCs/></w:rPr>"
            } else {
                ""
            };
            format!(
                r#"<w:r>{italic}<w:t xml:space="preserve">{}</w:t></w:r>"#,
                xml_escape(&with_numbers_kept(part))
            )
        })
        .collect();
    format!(r#"<w:p><w:pPr><w:ind w:left="720" w:hanging="720"/></w:pPr>{runs}</w:p>"#)
}

/// Each bar is two cells of a table, so that it can be edited and needs no picture. A long name
/// stands above its bar, or the bar would be as high as the name, and longer names would look like more.
/// All bars stay on one page, because they are there to be compared.
fn w_bars(bars: &Bars, look: &Look, rtl: bool) -> String {
    /// Twentieths of a point: the name, the longest bar and the number.
    const PARTS: (i64, i64, i64) = (2600, 5200, 1200);
    /// Letters of a name that stand in one line beside the bar.
    const BESIDE: usize = 22;
    const KEEP: &str = "<w:keepNext/>";
    let above = (bars.bars.iter()).any(|b| b.name.chars().count() > BESIDE);
    let bidi = if rtl { "<w:bidiVisual/>" } else { "" };
    let mut xml = w_line(&bars.caption, "Note", rtl, KEEP, "");
    for (n, bar) in bars.bars.iter().enumerate() {
        let keep = if n + 1 == bars.bars.len() { "" } else { KEEP };
        let longest = if above { PARTS.0 + PARTS.1 } else { PARTS.1 };
        let part = (bar.value / bars.max).clamp(0.0, 1.0);
        let long = ((longest as f64 * part) as i64).clamp(20, longest - 20);
        let cell = |width: i64, fill: &str, text: &str| {
            let shade = match fill {
                "" => String::new(),
                _ => format!(r#"<w:shd w:val="clear" w:color="auto" w:fill="{fill}"/>"#),
            };
            format!(
                r#"<w:tc><w:tcPr><w:tcW w:w="{width}" w:type="dxa"/>{shade}<w:vAlign w:val="center"/></w:tcPr>{}</w:tc>"#,
                w_line(text, "", rtl, keep, "")
            )
        };
        let mut widths = vec![long, longest - long, PARTS.2];
        let mut cells = cell(long, look.share_bar().0, "")
            + &cell(longest - long, look.share_bar().1, "")
            + &cell(PARTS.2, "", &bar.text);
        if above {
            let near = r#"<w:keepNext/><w:spacing w:before="40" w:after="20"/>"#;
            xml.push_str(&w_line(&bar.name, "", rtl, near, ""));
        } else {
            widths.insert(0, PARTS.0);
            cells.insert_str(0, &cell(PARTS.0, "", &bar.name));
        }
        let grid: String = (widths.iter())
            .map(|w| format!(r#"<w:gridCol w:w="{w}"/>"#))
            .collect();
        let _ = write!(
            xml,
            r#"<w:tbl><w:tblPr>{bidi}<w:tblW w:w="9000" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>{grid}</w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>{cells}</w:tr></w:tbl>"#
        );
        // Word joins two tables that touch, and their columns differ.
        let _ = write!(
            xml,
            r#"<w:p><w:pPr>{keep}<w:spacing w:before="0" w:after="0" w:line="80" w:lineRule="exact"/></w:pPr></w:p>"#
        );
    }
    xml
}

/// The picture stands in its own line. `n` is its number in the file.
fn w_plot(plot: &Plot, n: usize, alt: &str) -> String {
    /// Word measures in EMU: 9525 for a pixel, 635 for a twentieth of a point.
    const PIXEL: f64 = 9525.0;
    // The page between its margins, with room for a line above.
    let (width, height) = plot.fit(9026.0 * 635.0 / PIXEL, 13000.0 * 635.0 / PIXEL);
    let size = format!(
        r#"cx="{}" cy="{}""#,
        (width * PIXEL).floor(),
        (height * PIXEL).floor()
    );
    let main = "http://schemas.openxmlformats.org/drawingml/2006";
    let alt = xml_escape(alt);
    let blip = plot.blip(&format!("plot{n}"), &format!("lines{n}"));
    format!(
        r#"<w:p><w:pPr><w:pStyle w:val="Picture"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="{main}/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent {size}/><wp:docPr id="{n}" name="Plot {n}" descr="{alt}"/><a:graphic xmlns:a="{main}/main"><a:graphicData uri="{main}/picture"><pic:pic xmlns:pic="{main}/picture"><pic:nvPicPr><pic:cNvPr id="{n}" name="image{n}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill>{blip}<a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext {size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>"#
    )
}

fn simple_body(doc: &SimpleDoc, plots: &mut Vec<Plot>, look: &Look) -> String {
    let rtl = doc.locale.eq_ignore_ascii_case("ar");
    let mut body = w_p(&doc.title, "Heading1", rtl, false, true);
    for (n, text) in doc.paragraphs.iter().enumerate() {
        // Cut in two in Arabic text, "p < .001" reads as if the sign were turned round.
        let text = unbroken(text);
        let style = if n == 0 && doc.answer { "Answer" } else { "" };
        body.push_str(&w_p(&text, style, rtl, false, false));
    }
    let put_table = |body: &mut String, table: &SimpleTable, rtl: bool| {
        let (parts, size) = on_pages(table, f64::from(look.sizes().1), look.wide(), rtl);
        for part in &parts {
            if !part.title.is_empty() {
                body.push_str(&look.word_title(&part.name(), part.term.as_deref(), rtl));
            }
            body.push_str(&stay_together(
                look.word_table(part, size, rtl),
                &goes_on(part),
            ));
            if !part.note.is_empty() {
                body.push_str(&w_p(&part.note, "Note", rtl, false, false));
            }
            // Word joins two tables that touch.
            body.push_str(&w_p("", "Note", rtl, false, false));
        }
    };
    let put_plot = |body: &mut String, plots: &mut Vec<Plot>, plot: Plot, alt: &str| {
        body.push_str(&w_plot(&plot, plots.len() + 1, alt));
        plots.push(plot);
    };
    let put_picture = |body: &mut String, plots: &mut Vec<Plot>, picture: &Picture| {
        let Some(plot) = Plot::of(picture) else {
            return;
        };
        body.push_str(&look.word_title(&picture.title, None, rtl));
        put_plot(body, plots, plot, &picture.title);
        for text in &picture.reading {
            body.push_str(&w_p(text, "Note", rtl, false, false));
        }
        body.push_str(&w_p("", "Note", rtl, false, false));
    };
    for picture in &doc.pictures {
        put_picture(&mut body, plots, picture);
    }
    let is_note = |n: usize| matches!(doc.blocks.get(n), Some(SimpleBlock::Text { tone, .. }) if *tone == Tone::Note);
    for table in &doc.tables {
        put_table(&mut body, table, rtl);
    }
    for (n, block) in doc.blocks.iter().enumerate() {
        match block {
            // The last note under a table stands a little away from the words that follow it.
            SimpleBlock::Text { text, tone } if *tone == Tone::Note && !is_note(n + 1) => {
                let letters = if rtl { "" } else { "<w:i/><w:iCs/>" };
                let room = r#"<w:spacing w:after="200"/>"#;
                body.push_str(&w_line(&unbroken(text), "Note", rtl, room, letters));
            }
            SimpleBlock::Text { text, tone } => {
                let (strong, note) = (*tone == Tone::Strong, *tone == Tone::Note);
                // Arabic letters have no italics.
                body.push_str(&w_p(
                    &unbroken(text),
                    if note { "Note" } else { "" },
                    rtl,
                    note && !rtl,
                    strong,
                ));
            }
            SimpleBlock::Heading { level, text } => {
                let style = if *level < 3 { "Heading2" } else { "Heading3" };
                body.push_str(&w_p(text, style, rtl, false, true));
            }
            SimpleBlock::Table(table) if table.own => put_table(&mut body, table, rtl),
            SimpleBlock::Code { text } => body.push_str(&w_code(text)),
            SimpleBlock::Source { text } => body.push_str(&w_source(text)),
            SimpleBlock::Bars(bars) if bars.max > 0.0 => body.push_str(&w_bars(bars, look, rtl)),
            SimpleBlock::Bars(_) => {}
            // R's own tables read from left to right in both languages, as on the screen.
            SimpleBlock::Table(table) => put_table(&mut body, table, false),
            SimpleBlock::Picture(picture) => put_picture(&mut body, plots, picture),
            SimpleBlock::Image { data, alt } => {
                if let Some(plot) = Plot::read(data) {
                    put_plot(&mut body, plots, plot, alt);
                }
            }
        }
    }
    for (n, text) in doc.footnotes.iter().enumerate() {
        let style = if doc.is_source(n) { "Source" } else { "Note" };
        body.push_str(&w_p(&unbroken(text), style, rtl, false, false));
    }
    body
}

/// Self-contained printable HTML5 publication report with APA 7 CSS and zero external URLs.
pub fn generate_printable_html(input: &DocxInput<'_>) -> String {
    let rtl = input.locale.eq_ignore_ascii_case("ar");
    let dir = if rtl { "rtl" } else { "ltr" };
    let lang = if rtl { "ar" } else { "en" };
    let PublicTables {
        tables: pub_tables,
        unreadable,
        excluded_restricted,
    } = collect_public_tables(input.root_path, input.artifacts);

    let title = if rtl {
        input
            .workspace
            .title_ar
            .as_deref()
            .unwrap_or(&input.workspace.title)
    } else {
        &input.workspace.title
    };

    let mut sections = String::new();
    let _ = writeln!(
        sections,
        "<p class=\"notice\"><strong>{}</strong> {}</p>",
        if rtl {
            "تنبيه السرية:"
        } else {
            "CONFIDENTIALITY NOTICE:"
        },
        if rtl {
            format!("ملخص أدلة مجمّعة غير حساسة فقط. تم استبعاد {excluded_restricted} ملف/ملفات مقيّدة وجميع البيانات الخام وملفات RDS.")
        } else {
            format!("Aggregate non-sensitive evidence only. {excluded_restricted} restricted artifact(s), raw data, and RDS binaries are excluded.")
        }
    );

    // Table 1 counts
    if !input.workspace.expected_counts.is_empty() {
        let _ = writeln!(
            sections,
            "<section><h2>{}</h2><p class=\"tbl-num\">{}</p><p class=\"tbl-title\">{}</p><table class=\"apa\"><thead><tr><th>{}</th><th class=\"num\">{}</th><th class=\"num\">{}</th></tr></thead><tbody>",
            if rtl { "1. الأعداد الوصفية" } else { "1. Sample & Metadata Counts" },
            if rtl { "الجدول 1" } else { "Table 1" },
            if rtl { "المتوقع مقابل الفعلي" } else { "Expected vs. Observed Metadata Counts" },
            tr(rtl, "Metric", "البيان"),
            tr(rtl, "Expected", "المتوقع"),
            tr(rtl, "Observed", "الفعلي"),
        );
        for (k, exp) in &input.workspace.expected_counts {
            let obs = input
                .workspace
                .observed_counts
                .get(k)
                .map(|v| v.to_string())
                .unwrap_or_else(|| "NA".into());
            let _ = writeln!(
                sections,
                "<tr><td>{}</td><td class=\"num\">{}</td><td class=\"num\">{}</td></tr>",
                html_escape(&code_label(k, rtl)),
                exp,
                html_escape(&obs)
            );
        }
        sections.push_str("</tbody></table></section>");
    }

    // Section 2 hypotheses
    let _ = writeln!(
        sections,
        "<section><h2>{}</h2><ul>",
        if rtl {
            "2. مراجعات خطة البحث والفرضيات"
        } else {
            "2. Research Plan Revisions & Hypotheses"
        }
    );
    for h in input.hypotheses {
        let stmt = if rtl {
            h.statement_ar.as_deref().unwrap_or(&h.statement)
        } else {
            &h.statement
        };
        let _ = writeln!(
            sections,
            "<li><strong>{}</strong> [{}]: {} <span class=\"meta\">({})</span></li>",
            html_escape(&h.code),
            html_escape(&code_label(&h.status_label, rtl)),
            html_escape(stmt),
            html_escape(&h.source_ref)
        );
    }
    sections.push_str("</ul></section>");

    // Section 3 runs
    let _ = writeln!(
        sections,
        "<section><h2>{}</h2><table class=\"apa\"><thead><tr><th>{}</th><th>{}</th><th>{}</th><th>{}</th><th>{}</th></tr></thead><tbody>",
        if rtl {
            "3. سجل التنفيذ والحالة العلمية"
        } else {
            "3. Execution History & Scientific Status (All Outcomes Preserved)"
        },
        tr(rtl, "Analysis", "التحليل"),
        tr(rtl, "Origin", "المصدر"),
        tr(rtl, "Process", "التشغيل"),
        tr(rtl, "Scientific Status", "حالة النتيجة"),
        tr(rtl, "Warnings", "التحذيرات"),
    );
    for r in input.runs {
        let warn = warnings_text(&r.warnings, rtl);
        let _ = writeln!(
            sections,
            "<tr><td><code>{}</code></td><td>{}</td><td>{}</td><td>{}</td><td>{}</td></tr>",
            html_escape(&r.analysis_id),
            html_escape(&code_label(&r.origin, rtl)),
            process_label(&r.process_status, rtl),
            scientific_label(&r.scientific_status, rtl),
            html_escape(&warn)
        );
    }
    sections.push_str("</tbody></table></section>");

    // Section 4 aggregate tables
    let _ = writeln!(
        sections,
        "<section><h2>{}</h2>",
        if rtl {
            "4. جداول النتائج الإحصائية المجمّعة (APA 7)"
        } else {
            "4. Aggregate Statistical Evidence Tables (APA 7)"
        }
    );
    for (idx, tbl) in pub_tables.iter().enumerate() {
        let _ = writeln!(
            sections,
            "<p class=\"tbl-num\">{} {}</p><p class=\"tbl-title\">{}</p><table class=\"apa\"><thead><tr>",
            if rtl { "الجدول" } else { "Table" },
            idx + 2,
            html_escape(&tbl.relative_path)
        );
        for h in &tbl.headers {
            let _ = write!(sections, "<th>{}</th>", html_escape(h));
        }
        sections.push_str("</tr></thead><tbody>");
        for row in tbl.rows.iter().take(40) {
            sections.push_str("<tr>");
            for cell in row {
                let cls = if cell.numeric.is_some() {
                    " class=\"num\""
                } else {
                    ""
                };
                let val = if cell.is_na { "NA" } else { &cell.raw };
                let _ = write!(sections, "<td{cls}>{}</td>", html_escape(val));
            }
            sections.push_str("</tr>");
        }
        let _ = writeln!(
            sections,
            "</tbody></table><p class=\"tbl-note\">{}</p>",
            html_escape(&table_note(tbl, tbl.rows.len().min(40), rtl))
        );
    }
    for path in &unreadable {
        let _ = writeln!(
            sections,
            "<p class=\"tbl-note\">{}</p>",
            html_escape(&unreadable_table_note(path, rtl))
        );
    }
    sections.push_str("</section>");

    // Section 5 annotations
    let _ = writeln!(
        sections,
        "<section><h2>{}</h2>",
        if rtl {
            "5. التعليقات البشرية والقيود المنهجية"
        } else {
            "5. Human Annotations & Methodological Qualifications"
        }
    );
    if !input.annotations.is_empty() {
        sections.push_str("<ul>");
        for a in input.annotations {
            let _ = writeln!(
                sections,
                "<li><strong>{}</strong> ({}): {}</li>",
                html_escape(&a.author_label),
                html_escape(&a.created_at),
                html_escape(&a.body)
            );
        }
        sections.push_str("</ul>");
    }
    let _ = writeln!(
        sections,
        "<p class=\"meta\">{}</p></section>",
        if rtl {
            "لا يقوم Thesis Studio بإعادة تقدير النماذج أو اختيار الفرضيات حسب قيمة p أو إخفاء النتائج السلبية أو غير المنفّذة. رمز الخروج 0 لا يعني التحقق العلمي."
        } else {
            "Thesis Studio never re-estimates models, selects hypotheses by p-value, or hides failed, inadmissible, or NOT_RUN outcomes. Process exit code 0 never implies scientific verification."
        }
    );

    format!(
        r#"<!DOCTYPE html>
<html lang="{lang}" dir="{dir}">
<head>
<meta charset="utf-8"/>
<title>{}</title>
<style>
  @page {{ size: A4; margin: 18mm; }}
  * {{ box-sizing: border-box; }}
  body {{ font-family: "Georgia", "Times New Roman", "Segoe UI", serif; color: #1f2933; background: #fff; margin: 0 auto; max-width: 920px; padding: 28px 24px; line-height: 1.5; }}
  header {{ border-bottom: 2px solid #1e4b6e; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }}
  h1 {{ font-size: 1.5rem; margin: 0 0 4px 0; }}
  h2 {{ font-size: 1.12rem; color: #1e4b6e; margin: 22px 0 8px 0; border-bottom: 1px solid #d9e2ec; padding-bottom: 3px; }}
  .meta {{ font-size: 0.85rem; color: #52606d; }}
  .notice {{ background: #fef7e6; border: 1px solid #e0b45c; padding: 8px 12px; font-size: 0.85rem; border-radius: 4px; }}
  .tbl-num {{ font-weight: 700; margin: 14px 0 2px 0; font-size: 0.9rem; }}
  .tbl-title {{ font-style: italic; margin: 0 0 6px 0; font-size: 0.9rem; color: #334e68; }}
  .tbl-note {{ font-size: 0.78rem; color: #52606d; margin: 4px 0 14px 0; }}
  table.apa {{ width: 100%; border-collapse: collapse; font-size: 0.82rem; border-top: 2px solid #1f2933; border-bottom: 2px solid #1f2933; margin-bottom: 4px; }}
  table.apa thead tr {{ border-bottom: 1px solid #1f2933; }}
  table.apa th, table.apa td {{ text-align: start; padding: 5px 8px; border: none; vertical-align: top; overflow-wrap: anywhere; }}
  table.apa th.num, table.apa td.num {{ text-align: end; font-variant-numeric: tabular-nums; font-family: ui-monospace, Menlo, monospace; }}
  code {{ font-family: ui-monospace, Menlo, monospace; font-size: 0.85em; background: #f0f4f8; padding: 1px 4px; border-radius: 3px; }}
  .print-btn {{ padding: 6px 14px; background: #1e4b6e; color: #fff; border: none; border-radius: 4px; cursor: pointer; font-size: 0.85rem; white-space: nowrap; }}
  @media print {{ .no-print {{ display: none !important; }} body {{ padding: 0; max-width: none; }} }}
</style>
</head>
<body>
<header>
  <div>
    <h1>{}</h1>
    <div class="meta">{}</div>
  </div>
  <button class="print-btn no-print" onclick="window.print()">{}</button>
</header>
{sections}
</body>
</html>"#,
        html_escape(title),
        html_escape(title),
        html_escape(&study_line(input, rtl)),
        if rtl {
            "طباعة / حفظ PDF"
        } else {
            "Print / Save PDF"
        },
    )
}
