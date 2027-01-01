//! Runs the built-in analyses on an opened data file. R computes every number; this module sends it
//! coded numbers only and puts the real column and group names back into the result.

use crate::analysis_run::{run_script, WorkDir, RUN_PREFIX, SEM_TIME_LIMIT, TIME_LIMIT};
use crate::apart::{rows_outside, OnlyGroup};
use crate::dataset::{ColumnKind, Dataset};
use crate::design::{has_level, takes_rows_apart, told_of_rows, Rows};
use crate::error::{CoreError, CoreResult};
use crate::file_scores::FoundScore;
use crate::more::{self, More};
use crate::prepare::{prepare, record_of, Exclusion, Origin, PreparationRecord};
use crate::register::{takes, Part};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::sync::Arc;

pub(crate) const SCRIPT: &str = include_str!("../../../resources/r_bridge/analyze_data.R");
/// Mediation, moderation and questions about a regression, read by the script above.
const MODELS: &str = include_str!("../../../resources/r_bridge/models.R");
/// How well a regression predicts people it has not seen, read by the script above.
const PREDICTION: &str = include_str!("../../../resources/r_bridge/prediction.R");
/// Models of constructs measured by several items (PLS-SEM), read by the script above.
const PLS: &str = include_str!("../../../resources/r_bridge/pls.R");
/// The same kind of models fitted to covariances (CB-SEM, as in AMOS), read after the two above.
const SEM: &str = include_str!("../../../resources/r_bridge/sem.R");
/// What stands behind such a model: fit, the bootstrap in full, power and the answers to each item.
const PLS_DETAIL: &str = include_str!("../../../resources/r_bridge/pls_detail.R");
/// Everything a printed report of it has: matrices, scores, residuals, answers and settings.
const PLS_PRINTOUT: &str = include_str!("../../../resources/r_bridge/pls_printout.R");
const PLS_PREDICT: &str = include_str!("../../../resources/r_bridge/pls_predict.R");
const SEM_PRINTOUT: &str = include_str!("../../../resources/r_bridge/sem_printout.R");
/// The model of `SEM` for answers that are an order, such as "agree" above "neutral" (WLSMV).
const SEM_ORDERED: &str = include_str!("../../../resources/r_bridge/sem_ordered.R");
const SEM_EVERYONE: &str = include_str!("../../../resources/r_bridge/sem_everyone.R");
/// What matters most in it, and whether two groups share it.
const PLS_MORE: &str = include_str!("../../../resources/r_bridge/pls_more.R");
/// Long work, shared with other copies of R.
const SHARE: &str = include_str!("../../../resources/r_bridge/share.R");
/// Axes that are made of other axes.
const PLS_PARTS: &str = include_str!("../../../resources/r_bridge/pls_parts.R");
/// A construct that changes the strength of an arrow.
const PLS_MODERATED: &str = include_str!("../../../resources/r_bridge/pls_moderated.R");
const MODERATED_MEDIATION: &str = include_str!("../../../resources/r_bridge/moderated_mediation.R");
/// Two theories against the same data, read after the models.
const THEORIES: &str = include_str!("../../../resources/r_bridge/theories.R");
/// Rank tests, repeated measures and tests for categories, read by the script above.
const TESTS: &str = include_str!("../../../resources/r_bridge/tests.R");
/// The cause map, which also uses the models.
const CAUSE_MAP: &str = include_str!("../../../resources/r_bridge/cause_map.R");
/// People inside places, and change over time.
const MIXED: &str = include_str!("../../../resources/r_bridge/mixed.R");
const READERS: &str = include_str!("../../../resources/r_bridge/readers.R");
/// A regression with missing answers.
const MISSING: &str = include_str!("../../../resources/r_bridge/missing.R");
/// Whether an arrow of the covariance model differs between groups, read after the models and the fair comparison.
const SEM_GROUPS: &str = include_str!("../../../resources/r_bridge/sem_groups.R");
/// Groups that are hidden in the answers.
const FAIRNESS: &str = include_str!("../../../resources/r_bridge/fairness.R");
const PROFILES: &str = include_str!("../../../resources/r_bridge/profiles.R");
/// Two people, shares of factors, turning points and careless answers, read after the models.
const EXTRAS: &str = include_str!("../../../resources/r_bridge/extras.R");
/// The main analysis again under every other defensible choice, read by the script above.
const SHAKE: &str = include_str!("../../../resources/r_bridge/shake.R");
/// Numbers typed from the tables of a published study, read by the script above.
const PUBLISHED: &str = include_str!("../../../resources/r_bridge/published.R");
/// A result with two answers, read after the models.
const LOGISTIC: &str = include_str!("../../../resources/r_bridge/logistic.R");
/// Two groupings together, or groups with columns held constant, read after the models.
const FACTORIAL: &str = include_str!("../../../resources/r_bridge/factorial.R");
/// Which people a regression leans on, and whether it suits the data, read after the models.
const CHECKUP: &str = include_str!("../../../resources/r_bridge/checkup.R");
/// The axes behind a set of items.
const FACTORS: &str = include_str!("../../../resources/r_bridge/factors.R");
const RATERS: &str = include_str!("../../../resources/r_bridge/raters.R");
const OUTCOMES: &str = include_str!("../../../resources/r_bridge/outcomes.R");
/// The analyses of `more.rs`.
const STEADY: &str = include_str!("../../../resources/r_bridge/steady.R");
const MIXED_DESIGN: &str = include_str!("../../../resources/r_bridge/mixed_design.R");
const BLOCKS: &str = include_str!("../../../resources/r_bridge/blocks.R");
const COUNTING: &str = include_str!("../../../resources/r_bridge/counting.R");
const ESTIMATES: &str = include_str!("../../../resources/r_bridge/estimates.R");
const ANSWERS: &str = include_str!("../../../resources/r_bridge/answers.R");
const COUNTS: &str = include_str!("../../../resources/r_bridge/counts.R");
const WAITING: &str = include_str!("../../../resources/r_bridge/waiting.R");
const WEIGHTED: &str = include_str!("../../../resources/r_bridge/weighted.R");
const WHO_MISSING: &str = include_str!("../../../resources/r_bridge/who_missing.R");
/// The rest of `more.rs`, and studies gathered from their published numbers.
const TEST_ITEMS: &str = include_str!("../../../resources/r_bridge/test_items.R");
const PREFERENCES: &str = include_str!("../../../resources/r_bridge/preferences.R");
const ANSWER_MAP: &str = include_str!("../../../resources/r_bridge/answer_map.R");
const MANOVA: &str = include_str!("../../../resources/r_bridge/manova.R");
const PAIR_LINKS: &str = include_str!("../../../resources/r_bridge/pair_links.R");
const METHOD_BIAS: &str = include_str!("../../../resources/r_bridge/method_bias.R");
const TREND_CHANGE: &str = include_str!("../../../resources/r_bridge/trend_change.R");
const CLUSTERS: &str = include_str!("../../../resources/r_bridge/clusters.R");
const STUDIES: &str = include_str!("../../../resources/r_bridge/studies.R");
const MUST_HAVE: &str = include_str!("../../../resources/r_bridge/must_have.R");
const RECIPES: &str = include_str!("../../../resources/r_bridge/recipes.R");
const CHOICES: &str = include_str!("../../../resources/r_bridge/choices.R");
const JOINT_MODEL: &str = include_str!("../../../resources/r_bridge/joint_model.R");
/// The files beside the script, in the order they are read.
pub(crate) const PARTS: [(&str, &str); 56] = [
    ("models.R", MODELS),
    ("share.R", SHARE),
    ("prediction.R", PREDICTION),
    ("shake.R", SHAKE),
    ("pls.R", PLS),
    ("sem.R", SEM),
    ("pls_detail.R", PLS_DETAIL),
    ("pls_printout.R", PLS_PRINTOUT),
    ("sem_printout.R", SEM_PRINTOUT),
    ("sem_ordered.R", SEM_ORDERED),
    ("sem_everyone.R", SEM_EVERYONE),
    ("pls_more.R", PLS_MORE),
    ("pls_parts.R", PLS_PARTS),
    ("pls_moderated.R", PLS_MODERATED),
    ("moderated_mediation.R", MODERATED_MEDIATION),
    ("pls_predict.R", PLS_PREDICT),
    ("theories.R", THEORIES),
    ("tests.R", TESTS),
    ("cause_map.R", CAUSE_MAP),
    ("extras.R", EXTRAS),
    ("published.R", PUBLISHED),
    ("logistic.R", LOGISTIC),
    ("factorial.R", FACTORIAL),
    ("checkup.R", CHECKUP),
    ("factors.R", FACTORS),
    ("raters.R", RATERS),
    ("outcomes.R", OUTCOMES),
    ("steady.R", STEADY),
    ("mixed_design.R", MIXED_DESIGN),
    ("blocks.R", BLOCKS),
    ("counting.R", COUNTING),
    ("estimates.R", ESTIMATES),
    ("answers.R", ANSWERS),
    ("counts.R", COUNTS),
    ("waiting.R", WAITING),
    ("weighted.R", WEIGHTED),
    ("who_missing.R", WHO_MISSING),
    ("test_items.R", TEST_ITEMS),
    ("preferences.R", PREFERENCES),
    ("answer_map.R", ANSWER_MAP),
    ("manova.R", MANOVA),
    ("pair_links.R", PAIR_LINKS),
    ("method_bias.R", METHOD_BIAS),
    ("trend_change.R", TREND_CHANGE),
    ("clusters.R", CLUSTERS),
    ("studies.R", STUDIES),
    ("must_have.R", MUST_HAVE),
    ("recipes.R", RECIPES),
    ("choices.R", CHOICES),
    ("joint_model.R", JOINT_MODEL),
    ("mixed.R", MIXED),
    ("readers.R", READERS),
    ("fairness.R", FAIRNESS),
    ("sem_groups.R", SEM_GROUPS),
    ("missing.R", MISSING),
    ("profiles.R", PROFILES),
];

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum AnalysisKind {
    Descriptives,
    CompareGroups,
    Correlation,
    Regression,
    Reliability,
    /// The items of each chosen axis and the axes themselves. `variables` are score columns.
    ItemTable,
    /// Does a factor relate to the result through other columns? `variables` are held constant.
    Mediation,
    /// Does the relationship change with a third column? `variables` are held constant.
    Moderation,
    /// Constructs measured by several items, and the arrows between them (PLS-SEM).
    Pls,
    /// The same, fitted to the covariances of the items (CB-SEM). Without arrows it is a
    /// confirmatory factor analysis.
    Sem,
    /// Do the items measure the same in the groups of `group`, so that comparing them is fair?
    Fairness,
    /// Whether one way of answering could stand behind the axes (common-method bias).
    MethodBias,
    /// Which of two theories fits better: on the averages of `group`, or on the relationships of
    /// `variables` with the result.
    Theories,
    /// Two or more columns measured on the same people, such as before and after.
    Repeated,
    /// Two columns of categories: `outcome` in the rows of the table and `group` in its columns.
    Association,
    /// The effect of a factor according to a drawing of causes. `variables` are held constant.
    CauseMap,
    /// Does the result go with the first person (`focal`), the second (`moderator`), or how far apart
    /// they are? `variables` are held constant.
    Agreement,
    /// How much of the result goes with each factor.
    Importance,
    /// Does the relationship with `focal` change after some value? `variables` are held constant.
    Turning,
    /// Who shows signs of answering without reading. `variables` are items.
    AnswerSigns,
    /// What goes with one of two answers, such as passed or failed (logistic regression).
    Logistic,
    /// Averages by `group` and `second`, or by `group` with `variables` held constant.
    Factorial,
    /// Which axes lie behind the items in `variables` (exploratory factor analysis).
    FindFactors,
    /// Do several people who judged the same things agree? `variables` are the judges, or the items
    /// that experts judged.
    Raters,
    /// One comparison (`group` is a category) or one relationship (`group` is an amount), repeated for
    /// every column in `variables`.
    Outcomes,
    /// Numbers typed from a published study; see `published.rs`.
    Published,
    /// How different is the expected result at two values of one factor of a regression?
    Ask,
    /// How well does a regression predict people it has not seen?
    Prediction,
    /// Does the main result hold under the other choices that a careful researcher could defend?
    Shake,
    /// Does a regression suit the data, and does one person turn its answer?
    Checkup,
    /// A regression on people inside places: `group` says which place.
    Nested,
    /// How the same people change over three or more times. `variables` are the times in order.
    Growth,
    /// Do two people who judged the same cases agree? `further.others` are the second person's
    /// columns, in the order of `variables`.
    Readers,
    /// A regression that fills the missing answers many times instead of leaving people out.
    MissingAnswers,
    /// Hidden groups of people with alike answers to `variables`.
    Profiles,
    /// Reliability by halves, Guttman's lambdas and omega, or of a questionnaire given twice.
    Steadiness,
    /// Groups of `group` measured two or more times; `variables` are the times in order.
    MixedDesign,
    /// Groups compared on several results at once.
    Manova,
    /// Whether a link is stronger for one of the two people of a pair. `outcome` belongs to the first person and the one of
    /// `further.others` to the second; `variables` holds the factors two by two, that of the first person before that of the second.
    PairLinks,
    /// A regression whose factors enter in the steps of `more.steps`.
    Blocks,
    /// Relationships of `variables` with the columns of `further.others` held constant.
    Partial,
    /// Averages, or the share of one answer (`event`), against a number that is known already.
    KnownNumber,
    /// A question where people can choose several answers: `variables`, or a list inside `outcome`.
    ManyChoices,
    /// What goes with a result of three answers or more, in the order of `more.order`.
    ManyAnswers,
    /// What goes with a number of times. `further.others` may hold the time or size counted in.
    Counts,
    /// How long until something happens: `outcome` is the time, `further.others` says whether it
    /// happened (`event`) or the person was only followed until then.
    Waiting,
    /// Results for a population: `further.others` holds the columns behind the weights.
    Weighted,
    /// Who is missing: `variables` compared between people who left `further.others` empty, or answered
    /// late by `group`, and the rest; or the groups of `further.others` beside those who were asked.
    WhoMissing,
    /// The items of a test with right and wrong answers; `more.right` holds the right ones.
    TestItems,
    /// Which options do people prefer? `variables` are the options with their places, or questions
    /// that put two options against each other.
    Preferences,
    /// A map of two columns of categories (correspondence analysis).
    AnswerMap,
    /// Did the trend of `outcome` change at `more.number`? `group` holds the time, or nothing when the
    /// rows are the periods in order.
    TrendChange,
    /// Groups of people with alike answers, checked against a cloud without groups.
    Clusters,
    /// What was a high result never seen without (necessary condition analysis)?
    MustHave,
    /// Which things together lead to the result (fuzzy-set qualitative comparative analysis)?
    /// `more.sets` says who belongs to each set.
    Recipes,
    /// How do people choose between options that differ in several parts (choice experiment)?
    /// `variables` are the questions, or the parts when every option has a row of its own.
    Choices,
}

impl AnalysisKind {
    pub(crate) fn mode(self) -> &'static str {
        match self {
            Self::Descriptives => "descriptives",
            Self::CompareGroups => "compare_groups",
            Self::Correlation => "correlation",
            Self::Regression => "regression",
            Self::Reliability => "reliability",
            Self::ItemTable => "item_table",
            Self::Mediation => "mediation",
            Self::Moderation => "moderation",
            Self::Pls => "pls",
            Self::Sem => "sem",
            Self::Fairness => "fairness",
            Self::MethodBias => "method_bias",
            Self::Theories => "theories",
            Self::Repeated => "repeated",
            Self::Association => "association",
            Self::CauseMap => "cause_map",
            Self::Agreement => "agreement",
            Self::Importance => "importance",
            Self::Turning => "turning",
            Self::AnswerSigns => "answer_signs",
            Self::Published => "published",
            Self::Ask => "ask",
            Self::Prediction => "prediction",
            Self::Shake => "shake",
            Self::Logistic => "logistic",
            Self::Factorial => "factorial",
            Self::FindFactors => "find_factors",
            Self::Raters => "raters",
            Self::Outcomes => "outcomes",
            Self::Checkup => "checkup",
            Self::Nested => "nested",
            Self::Growth => "growth",
            Self::Readers => "readers",
            Self::MissingAnswers => "missing_answers",
            Self::Profiles => "profiles",
            Self::Steadiness => "steadiness",
            Self::MixedDesign => "mixed_design",
            Self::Manova => "manova",
            Self::PairLinks => "pair_links",
            Self::Blocks => "blocks",
            Self::Partial => "partial",
            Self::KnownNumber => "known_number",
            Self::ManyChoices => "many_choices",
            Self::ManyAnswers => "many_answers",
            Self::Counts => "counts",
            Self::Waiting => "waiting",
            Self::Weighted => "weighted",
            Self::WhoMissing => "who_missing",
            Self::TestItems => "test_items",
            Self::Preferences => "preferences",
            Self::AnswerMap => "answer_map",
            Self::TrendChange => "trend_change",
            Self::Clusters => "clusters",
            Self::MustHave => "must_have",
            Self::Recipes => "recipes",
            Self::Choices => "choices",
        }
    }
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CorrelationMethod {
    #[default]
    Pearson,
    Spearman,
    /// Tau-b: how often two people stand in the same order on both columns.
    Kendall,
}

/// Columns are given by key (`V1`...).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataAnalysisRequest {
    pub token: String,
    pub analysis: AnalysisKind,
    /// The measured column of a group comparison or a regression.
    #[serde(default)]
    pub outcome: Option<String>,
    #[serde(default)]
    pub group: Option<String>,
    /// The chosen columns, or the predictors of a regression.
    #[serde(default)]
    pub variables: Vec<String>,
    #[serde(default)]
    pub method: CorrelationMethod,
    /// Correlation only: use the same people for every pair.
    #[serde(default)]
    pub complete_rows: bool,
    /// Regression, mediation and moderation: standard errors that allow uneven spread (HC3).
    /// People inside places: also errors that take each place as one piece (CR2), in tables of their own.
    #[serde(default)]
    pub robust: bool,
    /// Group comparison and repeated measures: compare ranks instead of averages.
    #[serde(default)]
    pub ranks: bool,
    /// Group comparison of averages: add Scheffé's comparisons.
    #[serde(default)]
    pub scheffe: bool,
    /// Association: both columns are the same question, asked twice of the same people.
    #[serde(default)]
    pub paired: bool,
    /// Number columns whose values are codes of categories, not quantities.
    #[serde(default)]
    pub categories: Vec<String>,
    /// Values the person confirmed to mean "no answer".
    #[serde(default)]
    pub missing_codes: Vec<MissingCode>,
    /// Mediation and moderation only.
    #[serde(default)]
    pub model: Option<Model>,
    /// PLS-SEM and CB-SEM only.
    #[serde(default)]
    pub structure: Option<Structure>,
    /// Theories only: the two to compare.
    #[serde(default)]
    pub theories: Vec<Theory>,
    /// Cause map only.
    #[serde(default)]
    pub map: Option<CauseMap>,
    /// `Ask` only, beside the columns of the regression it is about.
    #[serde(default)]
    pub question: Option<Question>,
    /// `Shake` only, beside the choices of the analysis it is about.
    #[serde(default)]
    pub shake: Option<Shake>,
    /// People inside places, change over time, missing answers and hidden groups.
    #[serde(default)]
    pub further: Further,
    /// The smallest difference, or correlation, that matters to the person. Changes no number.
    #[serde(default)]
    pub matters: Option<f64>,
    /// Logistic regression only: the answer of `outcome` whose chances are asked about.
    #[serde(default)]
    pub event: Option<f64>,
    /// `Factorial` only: a second grouping column.
    #[serde(default)]
    pub second: Option<String>,
    /// `FindFactors` only.
    #[serde(default)]
    pub factoring: Option<Factoring>,
    /// `Raters` only.
    #[serde(default)]
    pub rating: Option<Rating>,
    /// The analyses of `more.rs` only.
    #[serde(default)]
    pub more: More,
    /// Rows of the file, as the spreadsheet counts them, that this run alone does without.
    #[serde(default)]
    pub leave_out: Vec<usize>,
    /// This run looks at one group of the people alone.
    #[serde(default)]
    pub only: Option<OnlyGroup>,
    /// Small choices that most people leave alone.
    #[serde(default)]
    pub details: Details,
}

/// Small choices that most people leave alone. What is left out stays as the app does it by itself.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct Details {
    /// Mediation, PLS-SEM and CB-SEM: how often people are drawn again for an interval.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub samples: Option<u32>,
    /// `ItemTable`: words for 3, 5 or 7 levels of a mean, or 0 for no words. Without it, as many as the
    /// scale has answers.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub levels: Option<u8>,
    /// Moderation, also inside mediation: look at the moderator one standard deviation around its mean, not at percentiles.
    #[serde(skip_serializing_if = "is_false")]
    pub around_mean: bool,
    /// Mediation: compare the routes with each other.
    #[serde(skip_serializing_if = "is_false")]
    pub contrasts: bool,
    /// Descriptives: skewness, kurtosis and the tests of a normal shape.
    #[serde(skip_serializing_if = "is_false")]
    pub shape: bool,
    /// The models: how sure the intervals are, in percent, when it is not 95.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub level: Option<u8>,
    /// The models: bootstrap intervals corrected for bias, not those of the percentiles.
    #[serde(skip_serializing_if = "is_false")]
    pub corrected: bool,
    /// The models: where the drawing of samples starts, when it is not the start of the app.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seed: Option<u32>,
    /// PLS-SEM: tests to one side, with the intervals that go with them.
    #[serde(skip_serializing_if = "is_false")]
    pub one_sided: bool,
    /// PLS-SEM: the factor weighting scheme, not the path weighting scheme.
    #[serde(skip_serializing_if = "is_false")]
    pub factor_scheme: bool,
    /// PLS-SEM, regression and the search for axes: the mean of a column in the place of its missing answers,
    /// not without the people who left one out.
    #[serde(skip_serializing_if = "is_false")]
    pub fill_means: bool,
    /// CB-SEM: the answers are an order, not numbers with equal steps. Another calculation, whose errors come from
    /// a formula, so nobody is drawn again.
    #[serde(skip_serializing_if = "is_false")]
    pub ordered: bool,
    /// CB-SEM: everybody who answered an item counts with what they answered, not only those who answered them all.
    /// Another calculation as well, whose errors come from a formula. It takes the answers as numbers.
    #[serde(skip_serializing_if = "is_false")]
    pub everyone: bool,
}

#[allow(clippy::trivially_copy_pass_by_ref)]
fn is_false(b: &bool) -> bool {
    !b
}

/// The other number of samples a person can ask for; 5,000 are drawn without asking.
pub(crate) const MANY_SAMPLES: u32 = 10_000;
/// R takes no larger start for its random numbers.
const LAST_SEED: u32 = i32::MAX as u32;

impl Details {
    /// Only what this analysis uses, so that a result does not record a choice that changed nothing.
    fn of(self, req: &DataAnalysisRequest) -> CoreResult<Self> {
        use AnalysisKind::{
            Ask, Checkup, CompareGroups, Correlation, FindFactors, Mediation, Moderation, Pls,
            Prediction, Regression, Repeated, Sem,
        };
        // The other ways of an analysis keep the settings of the analysis they are about.
        let analysis = (req.shake.as_ref())
            .filter(|_| req.analysis == AnalysisKind::Shake)
            .map_or(req.analysis, |s| s.base);
        // Opinions of experts are counted, and have no interval.
        let experts = analysis == AnalysisKind::Raters
            && (req.rating.as_ref()).is_some_and(|r| r.task == RatingTask::Experts);
        let moderated = analysis == Moderation
            || (analysis == Mediation && req.model.as_ref().is_some_and(|m| m.moderator.is_some()));
        // The questions after a regression are about the same people.
        let fills = matches!(
            analysis,
            Pls | Regression | FindFactors | Checkup | Ask | Prediction
        );
        let ordered = self.ordered && analysis == Sem;
        let everyone = self.everyone && analysis == Sem;
        if everyone && ordered {
            return Err(CoreError::InvalidArgument(
                "Answers taken as an order need people who answered every item".into(),
            ));
        }
        let drawn = matches!(analysis, Mediation | Pls | Sem) && !ordered && !everyone;
        let pls = analysis == Pls;
        let level = has_level(analysis) && !experts;
        let sides = matches!(analysis, Pls | CompareGroups | Correlation | Repeated);
        let used = Self {
            samples: self.samples.filter(|_| drawn),
            levels: self.levels.filter(|_| analysis == AnalysisKind::ItemTable),
            around_mean: self.around_mean && moderated,
            contrasts: self.contrasts && analysis == AnalysisKind::Mediation,
            shape: self.shape && analysis == AnalysisKind::Descriptives,
            level: (self.level).filter(|l| *l != 95 && level),
            corrected: self.corrected && drawn,
            seed: self.seed.filter(|_| drawn),
            one_sided: self.one_sided && sides,
            factor_scheme: self.factor_scheme && pls,
            fill_means: self.fill_means && fills,
            ordered,
            everyone,
        };
        if used.level.is_some_and(|l| ![90, 99].contains(&l)) {
            return Err(CoreError::InvalidArgument(
                "Unknown level of an interval".into(),
            ));
        }
        if used.seed.is_some_and(|s| !(1..=LAST_SEED).contains(&s)) {
            return Err(CoreError::InvalidArgument("Unknown start".into()));
        }
        if used.samples.is_some_and(|s| s != MANY_SAMPLES) {
            return Err(CoreError::InvalidArgument(
                "Unknown number of samples".into(),
            ));
        }
        if used.levels.is_some_and(|l| ![0, 3, 5, 7].contains(&l)) {
            return Err(CoreError::InvalidArgument(
                "Unknown number of levels".into(),
            ));
        }
        Ok(used)
    }

    /// What R reads.
    fn args(self) -> Vec<String> {
        let mut args = vec![];
        args.extend(self.samples.map(|s| format!("samples={s}")));
        args.extend(self.levels.map(|l| format!("levels={l}")));
        args.extend(self.level.map(|l| {
            let share = if l == 90 { "0.9" } else { "0.99" };
            format!("ci_level={share}")
        }));
        args.extend(self.seed.map(|s| format!("seed={s}")));
        if self.factor_scheme {
            args.push("scheme=factor".into());
        }
        for (name, on) in [
            ("around_mean", self.around_mean),
            ("contrasts", self.contrasts),
            ("shape", self.shape),
            ("corrected", self.corrected),
            ("one_sided", self.one_sided),
            ("fill_means", self.fill_means),
        ] {
            if on {
                args.push(format!("{name}=yes"));
            }
        }
        args
    }
}

/// What judges gave to each thing they judged.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Rating {
    pub task: RatingTask,
    /// Experts only: the answers, as people read them, that accept an item.
    #[serde(default)]
    pub accepted: Vec<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RatingTask {
    /// Answers without an order, such as types.
    Names,
    /// Answers with an order, such as low, middle and high.
    Ordered,
    /// Amounts, such as marks.
    Amounts,
    /// The opinions of experts on the items of a questionnaire; each row is an expert.
    Experts,
}

/// How axes are looked for behind a set of items.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct Factoring {
    /// How many axes; without it, `rule` finds a number.
    pub count: Option<usize>,
    #[serde(skip_serializing_if = "is_parallel")]
    pub rule: CountRule,
    pub extraction: Extraction,
    pub rotation: Rotation,
    /// Loadings below this many hundredths are left blank when the table is shown. Changes no number.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hide_below: Option<u8>,
}

/// What finds the number of axes when the person gives none.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CountRule {
    #[default]
    Parallel,
    /// Kaiser's: every eigenvalue above 1.
    Eigenvalue,
}

#[allow(clippy::trivially_copy_pass_by_ref)]
fn is_parallel(rule: &CountRule) -> bool {
    *rule == CountRule::Parallel
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Extraction {
    #[default]
    Axis,
    Components,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Rotation {
    #[default]
    Promax,
    /// Direct oblimin with delta 0.
    Oblimin,
    Varimax,
    None,
}

/// Choices of the later analyses: `others` by key in a request, by name in a result.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Further {
    /// Places: separate the average of a place from the distance of a person from it.
    pub split: bool,
    /// Change over time: when each column was measured, such as months.
    pub times: Vec<f64>,
    /// What may explain the change; the columns that help to fill gaps; or the columns to compare
    /// hidden groups on.
    pub others: Vec<String>,
    /// How many hidden groups. Without it, as many as fit best.
    pub count: Option<u8>,
}

/// The constructs of a PLS-SEM or CB-SEM model and its arrows: items by key in a request, by name in a result.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Structure {
    pub constructs: Vec<Construct>,
    /// Places in `constructs`: from, to.
    pub paths: Vec<[usize; 2]>,
    /// PLS-SEM only: the second construct changes the arrow from the first to the third.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub moderations: Vec<[usize; 3]>,
    /// CB-SEM only: pairs of items that share something beside their constructs.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub errors: Vec<[String; 2]>,
    /// CB-SEM only: pairs of places in `constructs`. What stays unexplained in the two goes together, as in two
    /// mediators that stand side by side.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rests: Vec<[usize; 2]>,
    /// Fairness only: items that may differ between the groups.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub released: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Construct {
    pub name: String,
    pub items: Vec<String>,
    /// The items make up the construct instead of reflecting it.
    #[serde(default)]
    pub formative: bool,
    /// The lowest and highest answer that the items allow. Without it, those that were given.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub range: Option<[f64; 2]>,
    /// PLS-SEM and CB-SEM: the places of the constructs that this one is made of. It then has no items.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub parts: Vec<usize>,
}

/// How R refers to a construct. Column keys start with other letters.
fn construct_key(place: usize) -> String {
    format!("L{}", place + 1)
}

/// A drawing of what affects what. The screen reads it and decides what to hold constant; here it
/// is checked, calculated with and kept with the result. Numbers are places in `nodes`.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct CauseMap {
    pub nodes: Vec<MapNode>,
    pub arrows: Vec<[usize; 2]>,
    pub focal: usize,
    pub outcome: usize,
    pub held: Vec<usize>,
    /// Causes that are not in the file, although they should be held constant.
    pub lacking: Vec<usize>,
    /// Pairs that the drawing says are unrelated once the columns after them are held constant.
    pub claims: Vec<Vec<usize>>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct MapNode {
    /// A column key in a request and its name in a result; the person's own words when `hidden`.
    pub name: String,
    pub hidden: bool,
    pub x: f64,
    pub y: f64,
}

impl CauseMap {
    fn columns(&self) -> impl Iterator<Item = &String> {
        self.nodes.iter().filter(|n| !n.hidden).map(|n| &n.name)
    }

    /// The key of a column on the map; an error for a hidden cause or a place that does not exist.
    fn column(&self, place: usize) -> CoreResult<&String> {
        match self.nodes.get(place) {
            Some(n) if !n.hidden => Ok(&n.name),
            _ => Err(CoreError::InvalidArgument(format!(
                "No column at place {place} of the map"
            ))),
        }
    }
}

/// Two values of one factor. A category is given by the numbers of its groups.
#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Question {
    pub factor: String,
    pub from: f64,
    pub to: f64,
    /// The smallest difference in the result that matters to the person.
    #[serde(default)]
    pub matters: Option<f64>,
}

/// The question as people read it.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NamedQuestion {
    pub factor: String,
    pub from: String,
    pub to: String,
    pub matters: Option<f64>,
    /// Groups rather than amounts.
    pub groups: bool,
    /// The other factors of the regression.
    pub others: Vec<String>,
}

/// What is tried again, and why the person chose the main analysis. The reason is written before any
/// other way is calculated, and is kept with all of them.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Shake {
    /// The main analysis: a comparison of groups, two measurements of the same people, a correlation or a regression.
    pub base: AnalysisKind,
    /// A correlation: the two columns. A regression: one of its rows, such as `V3` or `V3=2`.
    /// In a result: the names, with the group after its column.
    #[serde(default)]
    pub focal: Vec<String>,
    /// A regression: factors that could be in the model or not. In a result: their names.
    #[serde(default)]
    pub debated: Vec<String>,
    pub reason: String,
}

/// Every debatable factor doubles the ways.
const MAX_DEBATED: usize = 3;
const MAX_REASON: usize = 1000;

/// What a question about a regression can use: the values that the people in it have.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Factor {
    pub key: String,
    pub name: String,
    /// Lowest value, first quartile, third quartile and highest value of an amount.
    pub range: Option<[f64; 4]>,
    pub groups: Vec<FactorGroup>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FactorGroup {
    pub value: f64,
    pub text: String,
}

/// What one theory says. In a result, the targets are names instead of keys.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Theory {
    /// The person's own name for it. It never reaches R.
    pub name: String,
    pub claims: Vec<Claim>,
    /// Whether the same place means equal, or only that the theory does not order them.
    pub tied_equal: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Claim {
    /// A group (`V3=2`) or a factor (`V17`).
    pub target: String,
    /// Factors only: 1 and -1 for the direction, 0 for no relationship.
    #[serde(default)]
    pub sign: Option<i8>,
    /// 1 is the highest average or the strongest relationship.
    #[serde(default)]
    pub place: Option<u8>,
}

/// The parts of a mediation or moderation model: column keys in a request, names in a result.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Model {
    pub focal: String,
    /// In their order when `serial`.
    pub mediators: Vec<String>,
    pub moderator: Option<String>,
    /// Each mediator may lead to the next one.
    pub serial: bool,
    /// Mediation with a moderator: the arrows that it may change.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub moderates: Vec<Arrow>,
}

/// An arrow of a mediation model.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Arrow {
    /// From the factor to the mediators.
    First,
    /// From the mediators to the result.
    Last,
    /// From the factor to the result.
    Direct,
}

impl Arrow {
    fn name(self) -> &'static str {
        match self {
            Self::First => "first",
            Self::Last => "last",
            Self::Direct => "direct",
        }
    }
}

impl Model {
    fn columns(&self) -> impl Iterator<Item = &String> {
        std::iter::once(&self.focal)
            .chain(&self.mediators)
            .chain(&self.moderator)
    }
}

impl DataAnalysisRequest {
    /// Every column that takes part, except the items behind an axis score.
    pub(crate) fn columns(&self) -> impl Iterator<Item = &String> {
        (self
            .outcome
            .iter()
            .chain(&self.group)
            .chain(&self.second)
            .chain(&self.variables))
        .chain(self.model.iter().flat_map(Model::columns))
        .chain(
            self.structure
                .iter()
                .flat_map(|s| s.constructs.iter().flat_map(|c| &c.items)),
        )
        .chain(self.map.iter().flat_map(CauseMap::columns))
        .chain(&self.further.others)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MissingCode {
    pub column: String,
    pub value: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ResultLabel {
    pub key: String,
    /// Names from the person's file. Empty when `key` is a word that the screen translates.
    pub names: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultRow {
    pub label: ResultLabel,
    /// One entry per column of the table; `None` where the statistic does not apply.
    pub cells: Vec<Option<f64>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultTable {
    pub id: String,
    /// The column a frequency table is about.
    pub subject: Option<ResultLabel>,
    pub columns: Vec<ResultLabel>,
    pub rows: Vec<ResultRow>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultNote {
    pub code: String,
    /// The column or group it is about, or a plain number in `key`.
    pub detail: ResultLabel,
}

/// The rules by which the numbers are calculated. It goes up when the same request can give another number
/// than before. A result that was saved earlier keeps its numbers, so its words must not name the new
/// rules. Results from before this field count as 1. It goes up as well when the same numbers can bring another verdict.
pub const ENGINE: u32 = 15;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DataAnalysisResult {
    pub analysis: AnalysisKind,
    pub method: CorrelationMethod,
    pub outcome: Option<String>,
    pub group: Option<String>,
    pub model: Option<Model>,
    pub structure: Option<Structure>,
    pub theories: Vec<Theory>,
    pub map: Option<CauseMap>,
    pub question: Option<NamedQuestion>,
    pub shake: Option<Shake>,
    pub further: Further,
    pub matters: Option<f64>,
    pub second: Option<String>,
    pub factoring: Option<Factoring>,
    pub rating: Option<Rating>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub more: Option<More>,
    /// The rows of the file that only this run does without.
    pub left_out: Vec<usize>,
    /// The group that this run looked at alone, with the name of its column.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub only: Option<OnlyGroup>,
    pub details: Details,
    /// Regression only.
    pub factors: Vec<Factor>,
    pub tables: Vec<ResultTable>,
    /// Everything behind the result, for the report page only. It can hold the answers and scores
    /// of each person, so nothing that reads `tables` meets it: not the AI, the chapter or Word.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub printout: Vec<ResultTable>,
    pub notes: Vec<ResultNote>,
    pub complete_rows: bool,
    pub robust: bool,
    /// Values left out because the person said they mean "no answer".
    pub missing_codes: Vec<NamedCode>,
    /// How the prepared columns in this result were made.
    pub preparation: PreparationRecord,
    pub rows_used: usize,
    pub rows_total: usize,
    pub file_name: String,
    pub sheet: Option<String>,
    pub file_sha256: String,
    pub r_version: String,
    pub app_version: String,
    /// See [`ENGINE`].
    pub engine: u32,
    pub ran_at: String,
    /// The answers named in this result that only one person gave, of all in this run or of those without a gap
    /// where only these were counted. The optional assistant reads them under another name. The key is that of
    /// the column. For a person who alone ties the groups of several
    /// columns of a model together, the key has all of these columns, "V1|V2", and no names. The key "|" says that such
    /// people were looked for.
    pub said_by_one: Vec<ResultLabel>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NamedCode {
    pub column: String,
    pub value: f64,
}

pub(crate) fn numeric_column(data: &Dataset, key: &str) -> CoreResult<usize> {
    let i = known_column(data, key)?;
    let col = &data.summary.columns[i];
    if col.kind != ColumnKind::Numeric {
        return Err(CoreError::data("not_numeric", &col.name));
    }
    Ok(i)
}

pub(crate) fn known_column(data: &Dataset, key: &str) -> CoreResult<usize> {
    data.index_of(key)
        .ok_or_else(|| CoreError::InvalidArgument(format!("Unknown column '{key}'")))
}

/// Checks the choices and returns the arguments for the script.
pub(crate) fn script_args(data: &Dataset, req: &DataAnalysisRequest) -> CoreResult<Vec<String>> {
    if req.analysis == AnalysisKind::Shake {
        return shake_args(data, req);
    }
    let mut variables: Vec<&String> = Vec::new();
    for v in &req.variables {
        if !variables.contains(&v) {
            variables.push(v);
        }
    }
    let mode = match (req.analysis, req.ranks, req.paired) {
        (AnalysisKind::Sem, _, _) if req.details.ordered => "sem_ordered",
        (AnalysisKind::Sem, _, _) if req.details.everyone => "sem_everyone",
        (AnalysisKind::Sem, _, _) if req.group.is_some() => "sem_with_groups",
        (AnalysisKind::CompareGroups, true, _) => "compare_ranks",
        (AnalysisKind::Repeated, true, _) => "repeated_ranks",
        (AnalysisKind::Association, _, true) => "mcnemar",
        (kind, _, _) => kind.mode(),
    };
    let mut args = vec![mode.to_string()];
    let mut push = |name: &str, keys: &[&String]| {
        if !keys.is_empty() {
            let keys: Vec<&str> = keys.iter().map(|k| k.as_str()).collect();
            args.push(format!("{name}={}", keys.join(",")));
        }
    };
    let chosen = |key: &Option<String>| {
        key.clone()
            .ok_or_else(|| CoreError::data("choose_columns", ""))
    };
    // Averaging the codes of a category (1 = Cairo, 2 = Giza) would mean nothing.
    let quantity = |key: &String| {
        let i = numeric_column(data, key)?;
        if req.categories.contains(key) {
            return Err(CoreError::data(
                "not_numeric",
                &data.summary.columns[i].name,
            ));
        }
        Ok(())
    };
    let count = |task: &str| takes(req.analysis, Part::Columns, task).check(variables.len());
    match req.analysis {
        AnalysisKind::Descriptives => {
            count("")?;
            let mut numeric = Vec::new();
            let mut categorical = Vec::new();
            for v in &variables {
                let i = known_column(data, v)?;
                if data.summary.columns[i].kind == ColumnKind::Numeric
                    && !req.categories.contains(v)
                {
                    numeric.push(*v);
                }
                if data.is_categorical(i) || req.categories.contains(v) {
                    // Names and free text have a different value in almost every row.
                    if data.summary.columns[i].distinct > 200 {
                        return Err(CoreError::data(
                            "too_many_values",
                            &data.summary.columns[i].name,
                        ));
                    }
                    categorical.push(*v);
                }
            }
            push("numeric", &numeric);
            push("categorical", &categorical);
            let themes: Vec<&String> = (categorical.iter().copied())
                .filter(|v| {
                    let origin = data.index_of(v).map(|i| &data.summary.columns[i].origin);
                    matches!(origin, Some(Some(Origin::Theme { second: false, .. })))
                })
                .collect();
            if themes.len() > 1 {
                push("themes", &themes);
            }
        }
        AnalysisKind::CompareGroups => {
            let outcome = chosen(&req.outcome)?;
            let group = chosen(&req.group)?;
            quantity(&outcome)?;
            known_column(data, &group)?;
            if outcome == group {
                return Err(CoreError::data("same_column_twice", ""));
            }
            push("outcome", &[&outcome]);
            push("group", &[&group]);
            if req.scheffe {
                push("scheffe", &[&"yes".to_string()]);
            }
        }
        AnalysisKind::Repeated => {
            count("")?;
            for v in &variables {
                quantity(v)?;
            }
            push("variables", &variables);
        }
        AnalysisKind::Association => {
            let first = chosen(&req.outcome)?;
            let second = chosen(&req.group)?;
            if first == second {
                return Err(CoreError::data("same_column_twice", ""));
            }
            if req.paired {
                let (a, b) = same_two_answers(data, req, &first, &second)?;
                let text = |codes: [f64; 2]| codes.map(|c| c.to_string());
                push("first_codes", &text(a).iter().collect::<Vec<_>>());
                push("second_codes", &text(b).iter().collect::<Vec<_>>());
            }
            push("outcome", &[&first]);
            push("group", &[&second]);
        }
        AnalysisKind::Correlation | AnalysisKind::Reliability => {
            count("")?;
            for v in &variables {
                quantity(v)?;
            }
            push("variables", &variables);
            if req.analysis == AnalysisKind::Correlation {
                let method = match req.method {
                    CorrelationMethod::Pearson => "pearson",
                    CorrelationMethod::Spearman => "spearman",
                    CorrelationMethod::Kendall => "kendall",
                };
                push("method", &[&method.to_string()]);
                if req.complete_rows {
                    push("rows", &[&"complete".to_string()]);
                }
            }
        }
        AnalysisKind::Regression
        | AnalysisKind::Ask
        | AnalysisKind::Prediction
        | AnalysisKind::Checkup
        | AnalysisKind::Importance => {
            count("")?;
            let outcome = chosen(&req.outcome)?;
            quantity(&outcome)?;
            if variables.contains(&&outcome) {
                return Err(CoreError::data("same_column_twice", ""));
            }
            let mut text = Vec::new();
            for v in &variables {
                if data.summary.columns[known_column(data, v)?].kind == ColumnKind::Text
                    || req.categories.contains(v)
                {
                    text.push(*v);
                }
            }
            push("outcome", &[&outcome]);
            push("predictors", &variables);
            push("categorical", &text);
            // Robust standard errors change no prediction and no share.
            if req.robust && uses_robust_errors(req) {
                push("errors", &[&"hc3".to_string()]);
            }
            if req.analysis == AnalysisKind::Ask {
                let q = chosen_question(req)?;
                push("factor", &[&q.factor]);
                push("from", &[&q.from.to_string()]);
                push("to", &[&q.to.to_string()]);
            }
        }
        AnalysisKind::Logistic => {
            count("")?;
            let outcome = chosen(&req.outcome)?;
            let place = known_column(data, &outcome)?;
            if variables.contains(&&outcome) {
                return Err(CoreError::data("same_column_twice", ""));
            }
            if variables.len() > 30 {
                return Err(CoreError::data("too_many_columns", "30"));
            }
            let event = req
                .event
                .filter(|e| data.columns[place].values.contains(&Some(*e)))
                .filter(|e| !is_left_out(data, req, place, *e))
                .ok_or_else(|| CoreError::data("choose_event", ""))?;
            let mut categorical = Vec::new();
            for v in &variables {
                if data.summary.columns[known_column(data, v)?].kind == ColumnKind::Text
                    || req.categories.contains(v)
                {
                    categorical.push(*v);
                }
            }
            push("outcome", &[&outcome]);
            push("event", &[&event.to_string()]);
            push("predictors", &variables);
            push("categorical", &categorical);
        }
        AnalysisKind::Factorial => {
            let outcome = chosen(&req.outcome)?;
            let group = chosen(&req.group)?;
            quantity(&outcome)?;
            if req.second.is_none() && variables.is_empty() {
                return Err(CoreError::data("choose_columns", ""));
            }
            count("")?;
            for v in &variables {
                quantity(v)?;
            }
            let mut seen = vec![&outcome];
            for v in std::iter::once(&group)
                .chain(&req.second)
                .chain(variables.iter().copied())
            {
                known_column(data, v)?;
                if seen.contains(&v) {
                    return Err(CoreError::data("same_column_twice", ""));
                }
                seen.push(v);
            }
            push("outcome", &[&outcome]);
            push("group", &[&group]);
            push("second", &req.second.iter().collect::<Vec<_>>());
            push("covariates", &variables);
            if req.robust {
                push("errors", &[&"hc3".to_string()]);
            }
        }
        AnalysisKind::FindFactors => {
            count("")?;
            for v in &variables {
                quantity(v)?;
            }
            let how = req.factoring.unwrap_or_default();
            push("variables", &variables);
            if let Some(count) = how.count {
                if count == 0 {
                    return Err(CoreError::InvalidArgument("No axes to look for".into()));
                }
                push("count", &[&count.to_string()]);
            } else if how.rule == CountRule::Eigenvalue {
                push("rule", &[&"eigenvalue".to_string()]);
            }
            if how.hide_below.is_some_and(|h| !(1..100).contains(&h)) {
                return Err(CoreError::InvalidArgument(
                    "Unknown limit of loadings".into(),
                ));
            }
            let extraction = match how.extraction {
                Extraction::Axis => "axis",
                Extraction::Components => "components",
            };
            let rotation = match how.rotation {
                Rotation::Promax => "promax",
                Rotation::Oblimin => "oblimin",
                Rotation::Varimax => "varimax",
                Rotation::None => "none",
            };
            push("extraction", &[&extraction.to_string()]);
            push("rotation", &[&rotation.to_string()]);
        }
        AnalysisKind::Raters => {
            let rating =
                (req.rating.as_ref()).ok_or_else(|| CoreError::data("choose_columns", ""))?;
            let task = match rating.task {
                RatingTask::Names => "names",
                RatingTask::Ordered => "ordered",
                RatingTask::Amounts => "amounts",
                RatingTask::Experts => "experts",
            };
            count(task)?;
            push("task", &[&task.to_string()]);
            push("variables", &variables);
            match rating.task {
                RatingTask::Ordered | RatingTask::Amounts => {
                    for v in &variables {
                        quantity(v)?;
                    }
                }
                RatingTask::Names => {
                    // The same word can have another code in each column, and R sees codes only.
                    let mut levels: Vec<(String, String)> = Vec::new();
                    for v in &variables {
                        let (mut codes, mut places) = (vec![], vec![]);
                        for (code, text) in answers_of(data, req, v)? {
                            let known = levels.iter().position(|(t, _)| *t == text);
                            let place = known.unwrap_or_else(|| {
                                levels.push((text, format!("{v}:{code}")));
                                levels.len() - 1
                            });
                            codes.push(code.to_string());
                            places.push((place + 1).to_string());
                        }
                        push(&format!("codes_{v}"), &codes.iter().collect::<Vec<_>>());
                        push(&format!("place_{v}"), &places.iter().collect::<Vec<_>>());
                    }
                    let levels: Vec<&String> = levels.iter().map(|(_, r)| r).collect();
                    push("levels", &levels);
                }
                RatingTask::Experts => {
                    let mut any = false;
                    for v in &variables {
                        let codes: Vec<String> = answers_of(data, req, v)?
                            .into_iter()
                            .filter(|(_, text)| rating.accepted.contains(text))
                            .map(|(code, _)| code.to_string())
                            .collect();
                        any |= !codes.is_empty();
                        push(&format!("accept_{v}"), &codes.iter().collect::<Vec<_>>());
                    }
                    if !any {
                        return Err(CoreError::data("choose_accepted", ""));
                    }
                }
            }
        }
        AnalysisKind::Outcomes => {
            count("")?;
            let by = chosen(&req.group)?;
            if variables.contains(&&by) {
                return Err(CoreError::data("same_column_twice", ""));
            }
            for v in &variables {
                quantity(v)?;
            }
            let category = data.summary.columns[known_column(data, &by)?].kind == ColumnKind::Text
                || req.categories.contains(&by);
            push(if category { "group" } else { "factor" }, &[&by]);
            push("variables", &variables);
            if req.complete_rows {
                push("rows", &[&"complete".to_string()]);
            }
        }
        AnalysisKind::ItemTable => {
            count("")?;
            push("axes", &variables);
            let (totals, axes): (Vec<&String>, Vec<&String>) =
                variables.iter().partition(|v| is_total(data, v));
            push("totals", &totals);
            for v in &totals {
                let (_, min, max) = axis(data, v)?;
                push(&format!("range_{v}"), &[&min.to_string(), &max.to_string()]);
            }
            for v in axes {
                let (items, min, max) = axis(data, v)?;
                let reversed: Vec<&String> =
                    items.iter().filter(|k| is_reversed(data, k)).collect();
                push(&format!("items_{v}"), &items.iter().collect::<Vec<_>>());
                push(&format!("reversed_{v}"), &reversed);
                push(&format!("range_{v}"), &[&min.to_string(), &max.to_string()]);
            }
        }
        AnalysisKind::Mediation
        | AnalysisKind::Moderation
        | AnalysisKind::Agreement
        | AnalysisKind::Turning => {
            let outcome = chosen(&req.outcome)?;
            let model = chosen_model(req)?;
            quantity(&outcome)?;
            if matches!(
                req.analysis,
                AnalysisKind::Agreement | AnalysisKind::Turning
            ) {
                for v in std::iter::once(&model.focal).chain(&model.moderator) {
                    quantity(v)?;
                }
            }
            if let (AnalysisKind::Agreement, Some(second)) = (req.analysis, &model.moderator) {
                let ranges = [&model.focal, second].map(|k| axis(data, k).ok().map(|a| (a.1, a.2)));
                if let [Some(a), Some(b)] = ranges {
                    if a != b {
                        return Err(CoreError::data("different_scales", ""));
                    }
                }
            }
            for v in &model.mediators {
                quantity(v)?;
            }
            let mut seen = vec![&outcome];
            let mut text = Vec::new();
            for v in model.columns().chain(variables.iter().copied()) {
                if seen.contains(&v) {
                    return Err(CoreError::data("same_column_twice", ""));
                }
                seen.push(v);
                if data.summary.columns[known_column(data, v)?].kind == ColumnKind::Text
                    || req.categories.contains(v)
                {
                    text.push(v);
                }
            }
            push("outcome", &[&outcome]);
            push("focal", &[&model.focal]);
            push("mediators", &model.mediators.iter().collect::<Vec<_>>());
            push("moderator", &model.moderator.iter().collect::<Vec<_>>());
            if !model.moderates.is_empty() {
                let arrows: Vec<String> =
                    (model.moderates.iter()).map(|a| a.name().into()).collect();
                push("moderates", &arrows.iter().collect::<Vec<_>>());
            }
            push("covariates", &variables);
            push("categorical", &text);
            if model.serial {
                push("order", &[&"serial".to_string()]);
            }
            if req.robust && req.analysis != AnalysisKind::Turning {
                push("errors", &[&"hc3".to_string()]);
            }
        }
        AnalysisKind::AnswerSigns => {
            count("")?;
            for v in &variables {
                quantity(v)?;
            }
            push("variables", &variables);
            // Sentences and their opposites, as people answered them.
            let mut axes = Vec::new();
            for c in &data.summary.columns {
                let Some(Origin::Score {
                    items,
                    min,
                    max,
                    total: false,
                    ..
                }) = &c.origin
                else {
                    continue;
                };
                let source = |key: &String| match &data.summary.columns[data.index_of(key)?].origin
                {
                    Some(Origin::Reversed { from, .. }) => Some(from.clone()),
                    _ => None,
                };
                let asked = |k: &String| variables.contains(&k);
                let turned: Vec<String> = items.iter().filter_map(source).filter(asked).collect();
                let straight: Vec<&String> = items.iter().filter(|k| asked(k)).collect();
                if !turned.is_empty() && !straight.is_empty() {
                    push(
                        &format!("reversed_{}", c.key),
                        &turned.iter().collect::<Vec<_>>(),
                    );
                    push(&format!("straight_{}", c.key), &straight);
                    push(
                        &format!("range_{}", c.key),
                        &[&min.to_string(), &max.to_string()],
                    );
                    axes.push(&c.key);
                }
            }
            push("axes", &axes);
        }
        AnalysisKind::Shake => {
            return Err(CoreError::InvalidArgument(
                "Other ways need a main analysis".into(),
            ));
        }
        AnalysisKind::Published => {
            return Err(CoreError::InvalidArgument(
                "Published numbers have their own command".into(),
            ));
        }
        AnalysisKind::Pls
        | AnalysisKind::Sem
        | AnalysisKind::Fairness
        | AnalysisKind::MethodBias => {
            let structure = chosen_structure(req)?;
            for v in structure.constructs.iter().flat_map(|c| &c.items) {
                quantity(v)?;
            }
            let keys: Vec<String> = (0..structure.constructs.len()).map(construct_key).collect();
            push("constructs", &keys.iter().collect::<Vec<_>>());
            for (key, c) in keys.iter().zip(&structure.constructs) {
                push(&format!("items_{key}"), &c.items.iter().collect::<Vec<_>>());
                let parts: Vec<&String> = c.parts.iter().map(|i| &keys[*i]).collect();
                push(&format!("parts_{key}"), &parts);
            }
            if req.analysis == AnalysisKind::Pls {
                let formative = structure.constructs.iter().zip(&keys);
                let formative: Vec<&String> = formative
                    .filter(|(c, _)| c.formative)
                    .map(|(_, k)| k)
                    .collect();
                push("formative", &formative);
                let moderations: Vec<String> = structure
                    .moderations
                    .iter()
                    .map(|m| m.map(|i| keys[i].as_str()).join(":"))
                    .collect();
                push("moderations", &moderations.iter().collect::<Vec<_>>());
            } else {
                let errors: Vec<String> = structure.errors.iter().map(|p| p.join(":")).collect();
                push("errors", &errors.iter().collect::<Vec<_>>());
                let rests: Vec<String> = structure
                    .rests
                    .iter()
                    .map(|[a, b]| format!("{}:{}", keys[*a], keys[*b]))
                    .collect();
                push("rests", &rests.iter().collect::<Vec<_>>());
            }
            let paths: Vec<String> = structure
                .paths
                .iter()
                .map(|[from, to]| format!("{}:{}", keys[*from], keys[*to]))
                .collect();
            push("paths", &paths.iter().collect::<Vec<_>>());
            for (key, c) in keys.iter().zip(&structure.constructs) {
                if let Some([low, high]) = c.range {
                    push(
                        &format!("range_{key}"),
                        &[&low.to_string(), &high.to_string()],
                    );
                }
            }
            push("released", &structure.released.iter().collect::<Vec<_>>());
            if let Some(group) = &req.group {
                known_column(data, group)?;
                push("group", &[group]);
            }
        }
        AnalysisKind::Theories => {
            let outcome = chosen(&req.outcome)?;
            quantity(&outcome)?;
            let [first, second] = req.theories.as_slice() else {
                return Err(CoreError::data("choose_columns", ""));
            };
            let theories = [first, second];
            push("outcome", &[&outcome]);
            let mut targets: Vec<&String> = Vec::new();
            for c in theories.iter().flat_map(|t| &t.claims) {
                if !targets.contains(&&c.target) {
                    targets.push(&c.target);
                }
            }
            if let Some(group) = &req.group {
                known_column(data, group)?;
                if *group == outcome {
                    return Err(CoreError::data("same_column_twice", ""));
                }
                let mut values = Vec::new();
                for target in &targets {
                    let value = target
                        .strip_prefix(group.as_str())
                        .and_then(|t| t.strip_prefix('='))
                        .and_then(|v| v.parse::<f64>().ok())
                        .filter(|v| v.is_finite())
                        .ok_or_else(|| CoreError::data("choose_columns", ""))?;
                    values.push(value.to_string());
                }
                push("group", &[group]);
                push("targets", &values.iter().collect::<Vec<_>>());
            } else {
                count("")?;
                if variables.contains(&&outcome) {
                    return Err(CoreError::data("same_column_twice", ""));
                }
                let mut categorical = Vec::new();
                for v in &variables {
                    if data.summary.columns[known_column(data, v)?].kind == ColumnKind::Text
                        || req.categories.contains(v)
                    {
                        categorical.push(*v);
                    }
                }
                for target in &targets {
                    quantity(target)?;
                    if !variables.contains(target) {
                        return Err(CoreError::data("choose_columns", ""));
                    }
                }
                push("predictors", &variables);
                push("categorical", &categorical);
                push("targets", &targets);
            }
            if !takes(req.analysis, Part::Claims, "").hold(targets.len()) {
                return Err(CoreError::data("choose_columns", ""));
            }
            for (i, theory) in theories.iter().enumerate() {
                let claims: Vec<Option<&Claim>> = targets
                    .iter()
                    .map(|t| theory.claims.iter().find(|c| c.target == **t))
                    .collect();
                // In the script, place 0 and sign 9 stand for "the theory does not say".
                let places: Vec<String> = claims
                    .iter()
                    .map(|c| c.and_then(|c| c.place).unwrap_or(0).to_string())
                    .collect();
                let signs: Vec<String> = claims
                    .iter()
                    .map(|c| c.and_then(|c| c.sign).map_or(9, i8::signum).to_string())
                    .collect();
                push(
                    &format!("places{}", i + 1),
                    &places.iter().collect::<Vec<_>>(),
                );
                push(
                    &format!("signs{}", i + 1),
                    &signs.iter().collect::<Vec<_>>(),
                );
                let tied = if theory.tied_equal { "equal" } else { "open" };
                push(&format!("tied{}", i + 1), &[&tied.to_string()]);
            }
        }
        AnalysisKind::CauseMap => {
            let map = chosen_map(req)?;
            let outcome = map.column(map.outcome)?;
            quantity(outcome)?;
            let mut text = Vec::new();
            for v in map.columns() {
                if data.summary.columns[known_column(data, v)?].kind == ColumnKind::Text
                    || req.categories.contains(v)
                {
                    text.push(v);
                }
            }
            push("outcome", &[outcome]);
            push("focal", &[map.column(map.focal)?]);
            push("covariates", &variables);
            push("categorical", &text);
            for (i, claim) in map.claims.iter().enumerate() {
                let keys = claim.iter().map(|&place| map.column(place));
                push(&format!("check{i}"), &keys.collect::<CoreResult<Vec<_>>>()?);
            }
        }
        AnalysisKind::Readers => {
            let others: Vec<&String> = req.further.others.iter().collect();
            count("")?;
            if variables.len() != others.len() {
                return Err(CoreError::data("choose_columns", ""));
            }
            let mut seen: Vec<&String> = Vec::new();
            for v in variables.iter().chain(&others) {
                if seen.contains(v) {
                    return Err(CoreError::data("same_column_twice", ""));
                }
                seen.push(v);
            }
            push("variables", &variables);
            push("others", &others);
            for (i, (a, b)) in variables.iter().zip(&others).enumerate() {
                let (first, second) = shared_answers(data, req, a, b)?;
                push(
                    &format!("first{}", i + 1),
                    &first.iter().collect::<Vec<_>>(),
                );
                push(
                    &format!("second{}", i + 1),
                    &second.iter().collect::<Vec<_>>(),
                );
            }
        }
        AnalysisKind::Nested
        | AnalysisKind::Growth
        | AnalysisKind::MissingAnswers
        | AnalysisKind::Profiles => {
            let further = &req.further;
            let growth = req.analysis == AnalysisKind::Growth;
            count("")?;
            let both = further.others.len() + variables.len();
            takes(req.analysis, Part::Together, "").check(both)?;
            let mut seen: Vec<&String> = Vec::new();
            for v in req.columns() {
                known_column(data, v)?;
                if seen.contains(&v) {
                    return Err(CoreError::data("same_column_twice", ""));
                }
                seen.push(v);
            }
            if growth {
                let rising = further.times.windows(2).all(|t| t[0] < t[1]);
                if further.times.len() != variables.len()
                    || !rising
                    || !further.times.iter().all(|t| t.is_finite())
                {
                    return Err(CoreError::data("wrong_times", ""));
                }
            }
            if growth || req.analysis == AnalysisKind::Profiles {
                for v in &variables {
                    quantity(v)?;
                }
                push("variables", &variables);
            } else {
                let outcome = chosen(&req.outcome)?;
                quantity(&outcome)?;
                push("outcome", &[&outcome]);
                push("predictors", &variables);
            }
            if req.analysis == AnalysisKind::Nested {
                push("group", &[&chosen(&req.group)?]);
                if further.split {
                    push("split", &[&"yes".to_string()]);
                }
                if req.robust && uses_robust_errors(req) {
                    push("errors", &[&"places".to_string()]);
                }
            } else {
                push("others", &further.others.iter().collect::<Vec<_>>());
            }
            let times: Vec<String> = further.times.iter().map(f64::to_string).collect();
            if growth {
                push("times", &times.iter().collect::<Vec<_>>());
            }
            if let Some(count) = further
                .count
                .filter(|_| req.analysis == AnalysisKind::Profiles)
            {
                if !takes(req.analysis, Part::Kinds, "").hold(count.into()) {
                    return Err(CoreError::data("choose_columns", ""));
                }
                push("count", &[&count.to_string()]);
            }
            let text: Vec<&String> = variables
                .iter()
                .copied()
                .chain(&further.others)
                .filter(|v| {
                    req.categories.contains(v)
                        || data
                            .index_of(v)
                            .is_some_and(|i| data.summary.columns[i].kind == ColumnKind::Text)
                })
                .collect();
            push("categorical", &text);
        }
        AnalysisKind::Steadiness
        | AnalysisKind::MixedDesign
        | AnalysisKind::Manova
        | AnalysisKind::PairLinks
        | AnalysisKind::Blocks
        | AnalysisKind::Partial
        | AnalysisKind::KnownNumber
        | AnalysisKind::ManyChoices
        | AnalysisKind::ManyAnswers
        | AnalysisKind::Counts
        | AnalysisKind::Waiting
        | AnalysisKind::Weighted
        | AnalysisKind::WhoMissing
        | AnalysisKind::TestItems
        | AnalysisKind::Preferences
        | AnalysisKind::AnswerMap
        | AnalysisKind::TrendChange
        | AnalysisKind::Clusters
        | AnalysisKind::MustHave
        | AnalysisKind::Recipes
        | AnalysisKind::Choices => args = more::script_args(data, req)?,
    }
    args.extend(req.details.of(req)?.args());
    Ok(args)
}

/// Whether standard errors that allow uneven spread change anything in this analysis.
fn uses_robust_errors(req: &DataAnalysisRequest) -> bool {
    match req.analysis {
        AnalysisKind::Regression
        | AnalysisKind::Blocks
        | AnalysisKind::Ask
        | AnalysisKind::Checkup
        | AnalysisKind::Factorial => true,
        AnalysisKind::Turning => false,
        // Beside the errors of the model, for the factors only.
        AnalysisKind::Nested => !req.variables.is_empty(),
        _ => req.model.is_some(),
    }
}

/// More different answers than this are not categories to agree on.
const MAX_ANSWERS: usize = 50;

/// The answers in a column that count in this analysis: the code that R sees and the text.
pub(crate) fn answers_of(
    data: &Dataset,
    req: &DataAnalysisRequest,
    key: &str,
) -> CoreResult<Vec<(f64, String)>> {
    let i = known_column(data, key)?;
    let mut codes: Vec<f64> = (data.columns[i].values.iter().flatten().copied())
        .filter(|v| !is_left_out(data, req, i, *v))
        .collect();
    codes.sort_by(f64::total_cmp);
    codes.dedup();
    if codes.len() > MAX_ANSWERS {
        return Err(CoreError::data(
            "too_many_values",
            &data.summary.columns[i].name,
        ));
    }
    Ok((codes.into_iter())
        .map(|c| (c, data.value_text(i, c)))
        .collect())
}

/// More different answers than this are not categories that two people can agree on.
const MOST_AGREED_ANSWERS: usize = 20;

/// What the answers of two columns are called when they are put side by side: by their words. Names that the person gave
/// to numbers change nothing about which answers belong together: the numbers say it as before. Only where one name
/// stands at other numbers in the two columns do the names decide, and a number without a name then has the one that the
/// other column gives it, unless its own column has that name already. Answers that are left out have no say.
fn side_by_side<'a>(
    data: &'a Dataset,
    req: &DataAnalysisRequest,
    pair: [usize; 2],
) -> impl Fn(usize, f64) -> String + 'a {
    let about = |i: usize| &data.summary.columns[i];
    let bare = |i: usize| {
        about(i).kind == ColumnKind::Numeric && about(i).origin.is_none() && !about(i).labelled
    };
    let named =
        pair.iter().any(|i| about(*i).named) && pair.iter().all(|i| about(*i).named || bare(*i));
    let label = |i: usize, value: f64| {
        (value.fract() == 0.0)
            .then(|| data.columns[i].labels.get(&(value as i64)))
            .flatten()
    };
    let names = pair.map(|i| {
        (data.columns[i].values.iter().flatten())
            .filter(|v| !is_left_out(data, req, i, **v))
            .filter_map(|v| Some((label(i, *v)?, *v as i64)))
            .collect::<BTreeMap<_, _>>()
    });
    let crossed =
        (names[0].iter()).any(|(name, value)| names[1].get(name).is_some_and(|v| v != value));
    move |side, value| {
        if !named {
            return data.value_text(pair[side], value);
        }
        if !crossed {
            return value.to_string();
        }
        match label(pair[1 - side], value) {
            Some(other)
                if label(pair[side], value).is_none() && !names[side].contains_key(other) =>
            {
                other.clone()
            }
            _ => data.value_text(pair[side], value),
        }
    }
}

/// The codes of every answer in either column, one answer after another; "NA" where a column does
/// not have it. The same word can have another code in the other column.
fn shared_answers(
    data: &Dataset,
    req: &DataAnalysisRequest,
    first: &str,
    second: &str,
) -> CoreResult<(Vec<String>, Vec<String>)> {
    let mut codes: BTreeMap<String, [Option<f64>; 2]> = BTreeMap::new();
    let mut order: Vec<(f64, String)> = Vec::new();
    let called = side_by_side(
        data,
        req,
        [known_column(data, first)?, known_column(data, second)?],
    );
    for (side, key) in [first, second].into_iter().enumerate() {
        let i = known_column(data, key)?;
        let about = &data.summary.columns[i];
        if !data.is_categorical(i) || about.distinct > MOST_AGREED_ANSWERS {
            return Err(CoreError::data("not_categories", &about.name));
        }
        for value in data.columns[i].values.iter().flatten() {
            if is_left_out(data, req, i, *value) {
                continue;
            }
            let text = called(side, *value);
            if !codes.contains_key(&text) {
                order.push((*value, text.clone()));
            }
            codes.entry(text).or_default()[side] = Some(*value);
        }
    }
    order.sort_by(|a, b| a.0.total_cmp(&b.0));
    let of = |side: usize| {
        let code = |t: &String| codes[t][side].map_or("NA".to_string(), |v| v.to_string());
        order.iter().map(|(_, t)| code(t)).collect()
    };
    Ok((of(0), of(1)))
}

/// The codes of the two answers that both columns share, in the same order. R sees codes only, and
/// the same word can have another code in the other column.
fn same_two_answers(
    data: &Dataset,
    req: &DataAnalysisRequest,
    first: &str,
    second: &str,
) -> CoreResult<([f64; 2], [f64; 2])> {
    let called = side_by_side(
        data,
        req,
        [known_column(data, first)?, known_column(data, second)?],
    );
    let answers = |side: usize, key: &str| -> CoreResult<Vec<(String, f64)>> {
        let i = known_column(data, key)?;
        let found = answers_of(data, req, key)?;
        match found[..] {
            [_, _] => Ok((found.into_iter())
                .map(|(c, _)| (called(side, c), c))
                .collect()),
            _ => Err(CoreError::data(
                "two_answers_needed",
                &data.summary.columns[i].name,
            )),
        }
    };
    let (a, b) = (answers(0, first)?, answers(1, second)?);
    let other = |text: &str| b.iter().find(|(t, _)| t == text).map(|(_, code)| *code);
    match (other(&a[0].0), other(&a[1].0)) {
        (Some(x), Some(y)) => Ok(([a[0].1, a[1].1], [x, y])),
        _ => Err(CoreError::data("same_answers_needed", "")),
    }
}

/// Whether the person said that this value means "no answer" in this analysis.
pub(crate) fn is_left_out(
    data: &Dataset,
    req: &DataAnalysisRequest,
    column: usize,
    value: f64,
) -> bool {
    req.missing_codes
        .iter()
        .any(|m| m.value == value && m.column == data.summary.columns[column].key)
}

/// The choices of the main analysis, and what to try beside them.
fn shake_args(data: &Dataset, req: &DataAnalysisRequest) -> CoreResult<Vec<String>> {
    let shake = (req.shake.as_ref())
        .filter(|s| !s.reason.trim().is_empty() && s.reason.chars().count() <= MAX_REASON)
        .ok_or_else(|| CoreError::data("no_reason", ""))?;
    let wrong = |what: &str| Err(CoreError::InvalidArgument(what.to_string()));
    let main = DataAnalysisRequest {
        analysis: shake.base,
        ..req.clone()
    };
    let mut args = script_args(data, &main)?;
    args[0] = AnalysisKind::Shake.mode().to_string();
    args.push(format!("base={}", shake.base.mode()));
    let used = |key: &String| req.variables.contains(key);
    match (shake.base, &shake.focal[..]) {
        (AnalysisKind::Repeated, []) if req.variables.len() != 2 => {
            return wrong("Only two measurements can be tried in other ways")
        }
        (AnalysisKind::CompareGroups | AnalysisKind::Repeated, []) => {
            if req.ranks {
                args.push("ranks=yes".to_string());
            }
        }
        (AnalysisKind::Correlation, [a, b]) if a != b && used(a) && used(b) => {}
        // One route is named by its columns, from the factor to the result. Without a name it is all of them.
        (AnalysisKind::Mediation, route) => {
            let model = chosen_model(&main)?;
            let ends =
                |x: &String, y: &String| *x == model.focal && Some(y) == req.outcome.as_ref();
            let through = match route {
                [] => &[][..],
                [x, through @ .., y] if ends(x, y) && !through.is_empty() => through,
                _ => return wrong("This route is not in the model"),
            };
            if model.moderator.is_some() || through.iter().any(|m| !model.mediators.contains(m)) {
                return wrong("This route is not in the model");
            }
            if shake.debated.iter().any(|d| !used(d)) {
                return wrong("The factors to try must be in the model");
            }
            if !through.is_empty() {
                args.push(format!("route={}", through.join(",")));
            }
        }
        (AnalysisKind::Regression, [row]) => {
            let factor = row.split('=').next().unwrap_or_default().to_string();
            if !used(&factor) || shake.debated.iter().any(|d| *d == factor || !used(d)) {
                return wrong("The factors to try must be in the regression");
            }
        }
        _ => return wrong("This analysis cannot be tried in other ways"),
    }
    if !shake.focal.is_empty() && shake.base != AnalysisKind::Mediation {
        args.push(format!("focal={}", shake.focal.join(",")));
    }
    let mut debated: Vec<&str> = vec![];
    for d in &shake.debated {
        if !debated.contains(&d.as_str()) {
            debated.push(d);
        }
    }
    if debated.len() > MAX_DEBATED
        || (!matches!(
            shake.base,
            AnalysisKind::Regression | AnalysisKind::Mediation
        ) && !debated.is_empty())
    {
        return wrong("Too many factors to try with and without");
    }
    if !debated.is_empty() {
        args.push(format!("debated={}", debated.join(",")));
    }
    Ok(args)
}

/// The question of a request, if the regression can answer it.
fn chosen_question(req: &DataAnalysisRequest) -> CoreResult<&Question> {
    req.question
        .as_ref()
        .filter(|q| {
            req.variables.contains(&q.factor)
                && q.from.is_finite()
                && q.to.is_finite()
                && q.from != q.to
                && q.matters.is_none_or(|m| m.is_finite() && m > 0.0)
        })
        .ok_or_else(|| CoreError::data("incomplete_question", ""))
}

/// The model of a request, if it has the parts that its analysis needs and no others.
fn chosen_model(req: &DataAnalysisRequest) -> CoreResult<&Model> {
    let incomplete = || CoreError::data("choose_columns", "");
    let model = req.model.as_ref().ok_or_else(incomplete)?;
    let needs_mediators = req.analysis == AnalysisKind::Mediation;
    let needs_second = matches!(
        req.analysis,
        AnalysisKind::Moderation | AnalysisKind::Agreement
    );
    if model.focal.is_empty()
        || model.mediators.is_empty() == needs_mediators
        || (!needs_mediators && model.moderator.is_some() != needs_second)
    {
        return Err(incomplete());
    }
    // A direct relationship that changes alone leaves the mediation as it is.
    let changed = |arrow| model.moderates.contains(&arrow);
    let wrong = if needs_mediators && model.moderator.is_some() {
        model.serial
            || !(changed(Arrow::First) || changed(Arrow::Last))
            || (1..model.moderates.len())
                .any(|i| model.moderates[..i].contains(&model.moderates[i]))
    } else {
        !model.moderates.is_empty()
    };
    if wrong {
        return Err(CoreError::InvalidArgument("Invalid moderator".into()));
    }
    // Every indirect route is one more bootstrap interval, and mediators in sequence double the routes
    // each time. The least of a sequence needs no check: one mediator makes the same model either way.
    let part = match model.serial && model.mediators.len() > 1 {
        true => Part::Chain,
        false => Part::Mediators,
    };
    takes(req.analysis, part, "").check(model.mediators.len())?;
    takes(req.analysis, Part::Columns, "").check(req.variables.len())?;
    Ok(model)
}

const MAX_ITEMS: usize = 100;
/// The work for a covariance model grows much faster with its items.
const MAX_SEM_ITEMS: usize = 60;

/// An axis made of axes has at least two of them and no items. Each of them has items, belongs to one axis
/// only, and leaves its arrows to that axis.
fn right_parts(req: &DataAnalysisRequest, s: &Structure) -> CoreResult<()> {
    let inner: Vec<usize> = s.constructs.iter().flat_map(|c| c.parts.clone()).collect();
    if inner.is_empty() {
        return Ok(());
    }
    if req.group.is_some() {
        return Err(CoreError::data("parts_with_groups", ""));
    }
    if req.analysis == AnalysisKind::Sem && req.details.ordered {
        return Err(CoreError::data("parts_with_order", ""));
    }
    let whole = |c: &Construct| c.parts.is_empty() || (c.parts.len() > 1 && c.items.is_empty());
    let has_items = |i: &usize| s.constructs.get(*i).is_some_and(|c| c.parts.is_empty());
    let wrong = !matches!(req.analysis, AnalysisKind::Pls | AnalysisKind::Sem)
        || !s.constructs.iter().all(whole)
        || !inner.iter().all(has_items)
        || (1..inner.len()).any(|i| inner[..i].contains(&inner[i]))
        || s.paths.iter().flatten().any(|end| inner.contains(end));
    if wrong {
        return Err(CoreError::InvalidArgument("Invalid axis of axes".into()));
    }
    Ok(())
}

/// A moderated arrow is in the model, and so is the arrow of its moderator to the same result. The two
/// change places without changing the product, so each pair stands once for a result.
fn right_moderations(req: &DataAnalysisRequest, s: &Structure) -> CoreResult<()> {
    if s.moderations.is_empty() {
        return Ok(());
    }
    if req.group.is_some() {
        return Err(CoreError::data("moderations_with_groups", ""));
    }
    let again = |i: usize, [a, b, to]: [usize; 3]| {
        s.moderations[..i]
            .iter()
            .any(|m| *m == [a, b, to] || *m == [b, a, to])
    };
    let wrong = |(i, m): (usize, &[usize; 3])| {
        let [from, by, to] = *m;
        from == by || !s.paths.contains(&[from, to]) || !s.paths.contains(&[by, to]) || again(i, *m)
    };
    if req.analysis != AnalysisKind::Pls
        || !takes(req.analysis, Part::Moderations, "").hold(s.moderations.len())
        || s.moderations.iter().enumerate().any(wrong)
    {
        return Err(CoreError::InvalidArgument("Invalid moderation".into()));
    }
    Ok(())
}

/// Both constructs of a pair are explained by others, and no arrows lead from one to the other. So the two stand side
/// by side, and the model can always tell what their unexplained parts share from what the arrows carry.
fn right_rests(req: &DataAnalysisRequest, s: &Structure) -> CoreResult<()> {
    let leads = |from: usize, to: usize| {
        let mut reached = vec![from];
        let mut next = 0;
        while let Some(&at) = reached.get(next) {
            for [a, b] in &s.paths {
                if *a == at && !reached.contains(b) {
                    reached.push(*b);
                }
            }
            next += 1;
        }
        reached.contains(&to)
    };
    let explained = |i: usize| s.paths.iter().any(|[_, to]| *to == i);
    let wrong = |(i, [a, b]): (usize, &[usize; 2])| {
        let again = |p: &[usize; 2]| p.contains(a) && p.contains(b);
        !explained(*a)
            || !explained(*b)
            || leads(*a, *b)
            || leads(*b, *a)
            || s.rests[..i].iter().any(again)
    };
    if s.rests.is_empty() {
        return Ok(());
    }
    if req.analysis != AnalysisKind::Sem || s.rests.iter().enumerate().any(wrong) {
        return Err(CoreError::InvalidArgument(
            "Invalid pair of unexplained parts".into(),
        ));
    }
    Ok(())
}

/// The constructs and arrows of a request, if every construct has its own items and every arrow
/// joins two different constructs. R checks for circles and for constructs without an arrow.
fn chosen_structure(req: &DataAnalysisRequest) -> CoreResult<&Structure> {
    let incomplete = || CoreError::data("choose_columns", "");
    let s = req.structure.as_ref().ok_or_else(incomplete)?;
    let count = s.constructs.len();
    let fairness = req.analysis == AnalysisKind::Fairness;
    let sem = fairness || req.analysis == AnalysisKind::Sem;
    let bias = req.analysis == AnalysisKind::MethodBias;
    if req.analysis == AnalysisKind::Sem && req.group.is_some() {
        // The comparison needs everybody's answers, taken as numbers, and an arrow to compare.
        if req.details.ordered {
            return Err(CoreError::data("groups_with_order", ""));
        }
        if req.details.everyone {
            return Err(CoreError::data("groups_with_everyone", ""));
        }
        if s.paths.is_empty() {
            return Err(CoreError::data("groups_need_arrows", ""));
        }
    }
    let items_in_all: usize = s.constructs.iter().map(|c| c.items.len()).sum();
    if fairness && (req.group.is_none() || !s.paths.is_empty())
        || bias && (req.group.is_some() || !s.paths.is_empty() || items_in_all < 3)
    {
        return Err(incomplete());
    }
    if (s.paths.is_empty() && !sem && !bias)
        || s.constructs
            .iter()
            .any(|c| (c.items.is_empty() && c.parts.is_empty()) || c.name.trim().is_empty())
    {
        return Err(incomplete());
    }
    right_parts(req, s)?;
    let items: Vec<&String> = s.constructs.iter().flat_map(|c| &c.items).collect();
    takes(req.analysis, Part::Axes, "").check(count)?;
    let limit = if sem { MAX_SEM_ITEMS } else { MAX_ITEMS };
    if items.len() > limit {
        return Err(CoreError::data("too_many_columns", limit.to_string()));
    }
    let grouped = req.group.as_ref().is_some_and(|g| items.contains(&g));
    if grouped || (1..items.len()).any(|i| items[..i].contains(&items[i])) {
        return Err(CoreError::data("same_column_twice", ""));
    }
    for c in &s.constructs {
        if c.range
            .is_some_and(|[low, high]| !(low.is_finite() && high.is_finite() && low < high))
        {
            return Err(CoreError::data("wrong_range", &c.name));
        }
    }
    for (i, [from, to]) in s.paths.iter().enumerate() {
        if from == to || *from >= count || *to >= count || s.paths[..i].contains(&[*from, *to]) {
            return Err(CoreError::InvalidArgument("Invalid path".into()));
        }
    }
    right_moderations(req, s)?;
    // The groups are lined up by the items that are equal in them, and one item alone cannot show
    // whether it is.
    for c in &s.constructs {
        let equal = c.items.iter().filter(|v| !s.released.contains(v)).count();
        if fairness && equal < 2 {
            return Err(CoreError::data("too_many_released", &c.name));
        }
    }
    if s.released.iter().any(|v| !fairness || !items.contains(&v)) {
        return Err(CoreError::InvalidArgument("Invalid released item".into()));
    }
    right_rests(req, s)?;
    // The only item of a construct has no error of its own in the model.
    let has_error = |v: &String| {
        s.constructs
            .iter()
            .any(|c| c.items.len() > 1 && c.items.contains(v))
    };
    for (i, [a, b]) in s.errors.iter().enumerate() {
        let again = |p: &[String; 2]| p.contains(a) && p.contains(b);
        if !sem || a == b || !has_error(a) || !has_error(b) || s.errors[..i].iter().any(again) {
            return Err(CoreError::InvalidArgument("Invalid pair of errors".into()));
        }
    }
    Ok(s)
}

/// The map of a request, if its places exist and agree with the rest of the request.
fn chosen_map(req: &DataAnalysisRequest) -> CoreResult<&CauseMap> {
    let map = req
        .map
        .as_ref()
        .ok_or_else(|| CoreError::data("choose_columns", ""))?;
    takes(req.analysis, Part::Places, "").check(map.nodes.len())?;
    let columns: Vec<_> = map.columns().collect();
    let twice = (1..columns.len()).any(|i| columns[..i].contains(&columns[i]));
    if twice || map.focal == map.outcome {
        return Err(CoreError::data("same_column_twice", ""));
    }
    let held = map
        .held
        .iter()
        .map(|&place| map.column(place))
        .collect::<CoreResult<Vec<_>>>()?;
    let count = map.nodes.len();
    let fits = req.outcome.as_ref() == Some(map.column(map.outcome)?)
        && held.iter().copied().eq(&req.variables)
        && !map.held.contains(&map.focal)
        && !map.held.contains(&map.outcome)
        && map.arrows.iter().flatten().all(|&place| place < count)
        && (map.lacking.iter()).all(|&place| map.nodes.get(place).is_some_and(|n| n.hidden))
        && map.claims.len() <= count * count
        && map.claims.iter().all(|c| (2..=count).contains(&c.len()));
    if !fits {
        return Err(CoreError::InvalidArgument(
            "The map does not fit the request".into(),
        ));
    }
    Ok(map)
}

/// The averaged columns and the answer range behind a score column.
pub(crate) fn axis<'a>(data: &'a Dataset, key: &str) -> CoreResult<(&'a Vec<String>, i64, i64)> {
    match &data.summary.columns[known_column(data, key)?].origin {
        Some(Origin::Score {
            items, min, max, ..
        }) => Ok((items, *min, *max)),
        _ => Err(CoreError::data("choose_columns", "")),
    }
}

pub(crate) fn is_total(data: &Dataset, key: &str) -> bool {
    data.index_of(key).is_some_and(|i| {
        matches!(
            data.summary.columns[i].origin,
            Some(Origin::Score { total: true, .. })
        )
    })
}

pub(crate) fn is_reversed(data: &Dataset, key: &str) -> bool {
    data.index_of(key).is_some_and(|i| {
        matches!(
            data.summary.columns[i].origin,
            Some(Origin::Reversed { .. })
        )
    })
}

fn write_numbers(data: &Dataset, req: &DataAnalysisRequest, path: &Path) -> CoreResult<()> {
    let mut writer = csv::Writer::from_path(path)?;
    let mut items: Vec<&String> = vec![];
    if req.analysis == AnalysisKind::ItemTable {
        for v in &req.variables {
            items.extend(axis(data, v)?.0);
        }
    }
    // R sees only what this analysis needs.
    let used: Vec<usize> = (0..data.columns.len())
        .filter(|i| {
            let key = &data.summary.columns[*i].key;
            req.columns().any(|k| k == key) || items.contains(&key)
        })
        .collect();
    // Nothing but the number of people is asked about, and R skips lines without anything.
    if used.is_empty() {
        writer.write_record(["row"])?;
        for row in 1..=data.summary.rows {
            writer.write_record([row.to_string()])?;
        }
        writer.flush()?;
        return Ok(());
    }
    writer.write_record(used.iter().map(|i| &data.summary.columns[*i].key))?;
    let moments = more::moments(data, req)?;
    // One row is read across several columns, so no single column can be iterated instead.
    #[allow(clippy::needless_range_loop)]
    for row in 0..data.summary.rows {
        writer.write_record(used.iter().map(|&i| match data.columns[i].values[row] {
            Some(v) if !is_left_out(data, req, i, v) => match &moments {
                Some((time, at)) if *time == i => {
                    at.get(&v.to_bits()).map_or("NA".into(), i64::to_string)
                }
                _ => format!("{v}"),
            },
            // A lone empty field would become a blank line, which R skips.
            _ => "NA".to_string(),
        }))?;
    }
    writer.flush()?;
    Ok(())
}

/// Resolves `V3`, `V3=2`, `V3=2|V3=1` and constructs such as `L1|L2`. Any other word is left for the
/// screen to translate.
fn resolve(data: &Dataset, constructs: &[Construct], reference: &str) -> ResultLabel {
    let mut names = Vec::new();
    for part in reference.split('|') {
        // `~V3` is the absence of what V3 stands for. The key keeps the mark.
        let part = part.strip_prefix('~').unwrap_or(part);
        let (key, value) = match part.split_once('=') {
            Some((k, v)) => (k, v.parse::<f64>().ok()),
            None => (part, None),
        };
        if let Some(i) = data.index_of(key) {
            names.push(match value {
                Some(v) => data.value_text(i, v),
                None => data.result_name(i).to_string(),
            });
        } else if let Some(i) = (0..constructs.len()).find(|i| construct_key(*i) == key) {
            names.push(constructs[i].name.trim().to_string());
        }
    }
    ResultLabel {
        key: reference.to_string(),
        names,
    }
}

/// A mean or a sum that stood in the file already, calculated in SPSS or Excel.
fn file_score<'a>(data: &'a Dataset, key: &str) -> Option<&'a FoundScore> {
    data.summary.found.scores.iter().find(|s| s.column == key)
}

/// The columns that a column of the file was made from: the items of a score, or the question that a copy
/// repeats, turned round or as it is.
fn made_in_file<'a>(data: &'a Dataset, key: &str) -> Option<&'a [String]> {
    let copy = || data.summary.found.copies.iter().find(|c| c.column == key);
    (file_score(data, key).map(|s| &s.items[..]))
        .or_else(|| copy().map(|c| std::slice::from_ref(&c.of)))
}

/// The questions of the file behind some columns: a score stands on its items, a total on those of its axes.
fn questions_behind<'a>(data: &'a Dataset, keys: Vec<&'a String>) -> BTreeSet<&'a String> {
    let (mut open, mut seen, mut found) = (keys, BTreeSet::new(), BTreeSet::new());
    while let Some(key) = open.pop() {
        // Found scores can stand on each other in a circle when columns happen to fit both ways.
        if !seen.insert(key) {
            continue;
        }
        let from: &[String] = match data.index_of(key).map(|i| &data.summary.columns[i].origin) {
            Some(Some(Origin::Score { items, .. })) => items,
            Some(Some(Origin::Pair { from, .. } | Origin::Difference { from, .. })) => from,
            Some(Some(
                Origin::Coded { from, .. }
                | Origin::Theme { from, .. }
                | Origin::Reversed { from, .. },
            )) => std::slice::from_ref(from),
            _ => made_in_file(data, key).unwrap_or_default(),
        };
        if from.is_empty() {
            found.insert(key);
        }
        open.extend(from);
    }
    found
}

fn construct_of<'a>(constructs: &'a [Construct], key: &str) -> Option<&'a Construct> {
    (constructs.iter().enumerate())
        .find(|(i, _)| construct_key(*i) == key)
        .map(|(_, c)| c)
}

/// The questions behind a column, or behind all items of a construct and of the constructs that it is made of.
fn answers_in<'a>(
    data: &'a Dataset,
    constructs: &'a [Construct],
    key: &'a String,
) -> BTreeSet<&'a String> {
    let Some(whole) = construct_of(constructs, key) else {
        return questions_behind(data, vec![key]);
    };
    let parts = whole.parts.iter().filter_map(|i| constructs.get(*i));
    questions_behind(data, parts.chain([whole]).flat_map(|c| &c.items).collect())
}

/// Columns whose relationship is asked about although the same answers stand in both, such as an axis and
/// the total that it is part of. Such a relationship is there with random answers too.
fn overlapping_columns(data: &Dataset, req: &DataAnalysisRequest) -> Vec<ResultNote> {
    use AnalysisKind as A;
    let constructs = req.structure.as_ref().map_or(&[][..], |s| &s.constructs);
    let axes: Vec<String> = (0..constructs.len()).map(construct_key).collect();
    let pairs: Vec<(&String, &String)> = match req.analysis {
        A::Correlation | A::Partial => (req.variables.iter().enumerate())
            .flat_map(|(i, a)| req.variables[i + 1..].iter().map(move |b| (a, b)))
            .collect(),
        A::Outcomes => (req.group.iter())
            .flat_map(|a| req.variables.iter().map(move |b| (a, b)))
            .collect(),
        A::Manova => (req.group.iter().chain(&req.further.others))
            .flat_map(|a| req.variables.iter().map(move |b| (a, b)))
            .collect(),
        A::PairLinks => (req.outcome.iter().chain(&req.further.others))
            .flat_map(|a| req.variables.iter().map(move |b| (a, b)))
            .collect(),
        A::Regression
        | A::Blocks
        | A::Mediation
        | A::Moderation
        | A::CauseMap
        | A::Importance
        | A::Turning
        | A::Ask
        | A::Prediction
        | A::Factorial
        | A::Nested
        | A::MustHave
        | A::Counts
        | A::ManyAnswers
        | A::Logistic => {
            let model = req.model.as_ref();
            let between =
                (model.iter()).flat_map(|m| m.mediators.iter().map(move |b| (&m.focal, b)));
            let causes: Vec<&String> = (req.variables.iter())
                .chain(model.iter().flat_map(|m| m.columns()))
                .chain(&req.further.others)
                .collect();
            (req.outcome.iter())
                .flat_map(|a| causes.iter().map(move |b| (a, *b)))
                .chain(between)
                .collect()
        }
        // The arrows of a model; its constructs stand for all their items.
        A::Pls | A::Sem => (req.structure.iter())
            .flat_map(|s| &s.paths)
            .filter_map(|[from, to]| Some((axes.get(*from)?, axes.get(*to)?)))
            .collect(),
        _ => vec![],
    };
    let is_score = |key: &str| {
        let origin = data.index_of(key).map(|i| &data.summary.columns[i].origin);
        matches!(origin, Some(Some(Origin::Score { .. })))
            || file_score(data, key).is_some()
            || construct_of(constructs, key).is_some()
    };
    let mut found: Vec<(&str, String)> = vec![];
    for (a, b) in pairs {
        let [one, other] = [a, b].map(|key| answers_in(data, constructs, key));
        if a == b || one.is_disjoint(&other) {
            continue;
        }
        let about = if is_score(a) && other.is_subset(&one) {
            ("part_of_whole", format!("{b}|{a}"))
        } else if is_score(b) && one.is_subset(&other) {
            ("part_of_whole", format!("{a}|{b}"))
        } else {
            ("same_answers", format!("{a}|{b}"))
        };
        if !found.contains(&about) {
            found.push(about);
        }
    }
    // What is held constant can take a part of a column itself away, and not only what stands behind it.
    if req.analysis == A::Partial {
        for (a, held) in (req.variables.iter())
            .flat_map(|a| req.further.others.iter().map(move |held| (a, held)))
        {
            let [one, other] = [a, held].map(|key| answers_in(data, constructs, key));
            if a != held && !one.is_disjoint(&other) {
                found.push(("held_shares", format!("{a}|{held}")));
            }
        }
    }
    (found.into_iter())
        .map(|(code, reference)| ResultNote {
            code: code.into(),
            detail: resolve(data, constructs, &reference),
        })
        .collect()
}

/// What a result has to say about rows that go together.
fn rows_together(data: &Dataset, req: &DataAnalysisRequest) -> Vec<ResultNote> {
    (told_of_rows(data, req).into_iter())
        .map(|(code, reference)| ResultNote {
            code: code.into(),
            detail: resolve(data, &[], &reference),
        })
        .collect()
}

/// Rows that stand in the file more than once, where the tests take every row for another person. Whoever said
/// that rows are the same people again, or two of a pair, is told of that instead.
fn rows_repeat(data: &Dataset, req: &DataAnalysisRequest) -> Option<ResultNote> {
    let known = data.preparation.design.as_ref().map(|d| d.rows);
    let known = matches!(known, Some(Rows::Times | Rows::Pairs));
    let copied = match takes_rows_apart(req) && !known {
        true => crate::data_check::copied_rows(data),
        false => 0,
    };
    (copied > 0).then(|| ResultNote {
        code: "rows_repeat".into(),
        detail: ResultLabel {
            key: copied.to_string(),
            names: vec![],
        },
    })
}

/// Items that hold the same answers for everybody: a question that was copied makes its axis look steadier
/// than it is.
fn twin_items(data: &Dataset, req: &DataAnalysisRequest) -> Vec<ResultNote> {
    use AnalysisKind as A;
    let of_axes = matches!(req.analysis, A::Reliability | A::Steadiness | A::Pls);
    if !of_axes || data.summary.rows < 10 {
        return vec![];
    }
    let mut seen: BTreeMap<Vec<Option<u64>>, &String> = BTreeMap::new();
    let mut found = vec![];
    for key in req.columns() {
        let Some(i) = (data.index_of(key)).filter(|i| data.summary.columns[*i].distinct > 1) else {
            continue;
        };
        let answers = (data.columns[i].values.iter())
            .map(|v| v.map(|v| (v + 0.0).to_bits()))
            .collect();
        let first = *seen.entry(answers).or_insert(key);
        if first != key {
            found.push(ResultNote {
                code: "twin_items".into(),
                detail: resolve(data, &[], &format!("{first}|{key}")),
            });
        }
    }
    found
}

/// More different answers than this are no longer steps such as "agree" and "strongly agree".
const MOST_STEPS: usize = 7;

/// Items with answers such as 1 to 5, which the models of axes take for numbers with equal steps. The note
/// holds the smallest number of different answers.
fn answers_as_numbers(data: &Dataset, req: &DataAnalysisRequest) -> Option<ResultNote> {
    let ordered = req.analysis == AnalysisKind::Sem && req.details.ordered;
    if ordered || !matches!(req.analysis, AnalysisKind::Sem | AnalysisKind::Fairness) {
        return None;
    }
    let items = (req.structure.iter()).flat_map(|s| s.constructs.iter().flat_map(|c| &c.items));
    let steps = items
        .filter_map(|key| data.index_of(key))
        .filter(|i| {
            data.columns[*i]
                .values
                .iter()
                .flatten()
                .all(|v| v.fract() == 0.0)
        })
        .map(|i| data.summary.columns[i].distinct)
        .filter(|distinct| *distinct <= MOST_STEPS)
        .min()?;
    Some(ResultNote {
        code: "answers_as_numbers".into(),
        detail: ResultLabel {
            key: steps.to_string(),
            names: vec![],
        },
    })
}

pub fn run_analysis(
    data: &Dataset,
    req: &DataAnalysisRequest,
    rscript: &Path,
) -> CoreResult<DataAnalysisResult> {
    if req.token != data.summary.token {
        return Err(CoreError::data("file_changed", ""));
    }
    if req.matters.is_some_and(|m| !m.is_finite() || m <= 0.0) {
        return Err(CoreError::InvalidArgument(
            "The smallest difference that matters must be above zero".into(),
        ));
    }
    let left_out = rows_left_out(data, req)?;
    let own = data_of_this_run(data, req)?;
    let excluded_always = data.summary.excluded.clone();
    let data = own.as_ref().unwrap_or(data);
    let args = script_args(data, req)?;
    let work = WorkDir::new(RUN_PREFIX)?;
    write_numbers(data, req, &work.0.join("data.csv"))?;
    // Every sample of a moderated model goes back to the answers of the people, or has more to work out.
    let moderated = (req.structure.as_ref()).is_some_and(|s| !s.moderations.is_empty())
        || (req.model.as_ref()).is_some_and(|m| !m.moderates.is_empty());
    // Up to 24 mediations, each with samples of its own.
    let many_mediations = (req.shake.as_ref()).is_some_and(|s| s.base == AnalysisKind::Mediation);
    let long = req.analysis == AnalysisKind::Sem || moderated || many_mediations;
    let limit = if long || req.details.samples.is_some() {
        SEM_TIME_LIMIT
    } else {
        TIME_LIMIT
    };
    let raw = run_script(rscript, &work, &args, limit)?;

    let used: Vec<String> = req.columns().cloned().collect();
    let (mut preparation, sources) = record_of(data, &used);
    preparation.excluded = excluded_always;
    // Values left out for this analysis only, and those left out for every analysis.
    let everywhere = data.preparation.missing.iter();
    let mut missing_codes: Vec<NamedCode> = vec![];
    for m in req.missing_codes.iter().chain(everywhere.filter(|m| {
        // With two people in a row, the column `V3` became `V3a` and `V3b`.
        sources
            .iter()
            .any(|k| k.trim_end_matches(['a', 'b']) == m.column)
    })) {
        let file = data.base.as_deref().unwrap_or(data);
        let from = if data.index_of(&m.column).is_some() {
            data
        } else {
            file
        };
        let code = NamedCode {
            column: column_name(from, &m.column),
            value: m.value,
        };
        if !missing_codes.contains(&code) {
            missing_codes.push(code);
        }
    }

    let constructs = req.structure.as_ref().map_or(&[][..], |s| &s.constructs);
    let mut result = DataAnalysisResult {
        analysis: req.analysis,
        method: req.method,
        outcome: req.outcome.as_deref().map(|k| column_name(data, k)),
        group: req.group.as_deref().map(|k| column_name(data, k)),
        model: req.model.as_ref().map(|m| Model {
            focal: column_name(data, &m.focal),
            mediators: m.mediators.iter().map(|k| column_name(data, k)).collect(),
            moderator: m.moderator.as_deref().map(|k| column_name(data, k)),
            ..m.clone()
        }),
        structure: req.structure.as_ref().map(|s| Structure {
            constructs: s
                .constructs
                .iter()
                .map(|c| Construct {
                    name: c.name.trim().to_string(),
                    items: c.items.iter().map(|k| column_name(data, k)).collect(),
                    ..c.clone()
                })
                .collect(),
            released: (s.released.iter()).map(|k| column_name(data, k)).collect(),
            errors: (s.errors.iter())
                .map(|p| p.each_ref().map(|k| column_name(data, k)))
                .collect(),
            ..s.clone()
        }),
        theories: req
            .theories
            .iter()
            .map(|t| Theory {
                name: t.name.trim().chars().take(80).collect(),
                claims: (t.claims.iter())
                    .map(|c| Claim {
                        target: resolve(data, &[], &c.target).names.concat(),
                        ..c.clone()
                    })
                    .collect(),
                ..t.clone()
            })
            .collect(),
        map: req.map.as_ref().map(|m| CauseMap {
            nodes: (m.nodes.iter())
                .map(|n| MapNode {
                    name: if n.hidden {
                        n.name.clone()
                    } else {
                        column_name(data, &n.name)
                    },
                    ..n.clone()
                })
                .collect(),
            ..m.clone()
        }),
        question: (req.question.as_ref())
            .filter(|_| req.analysis == AnalysisKind::Ask)
            .map(|q| named_question(data, req, q)),
        shake: (req.shake.as_ref())
            .filter(|_| req.analysis == AnalysisKind::Shake)
            .map(|s| named_shake(data, s)),
        further: Further {
            others: (req.further.others.iter())
                .map(|k| column_name(data, k))
                .collect(),
            ..req.further.clone()
        },
        matters: req.matters,
        second: (req.second.as_deref())
            .filter(|_| req.analysis == AnalysisKind::Factorial)
            .map(|k| column_name(data, k)),
        factoring: (req.factoring).filter(|_| req.analysis == AnalysisKind::FindFactors),
        rating: (req.rating.clone()).filter(|_| req.analysis == AnalysisKind::Raters),
        more: more::recorded(data, req),
        left_out,
        only: req.only.as_ref().map(|only| OnlyGroup {
            column: column_name(data, &only.column),
            ..only.clone()
        }),
        details: req.details.of(req)?,
        factors: vec![],
        tables: vec![],
        printout: vec![],
        notes: vec![],
        complete_rows: req.complete_rows,
        robust: req.robust && uses_robust_errors(req),
        missing_codes,
        preparation,
        rows_used: 0,
        rows_total: data.summary.rows,
        file_name: data.summary.file_name.clone(),
        sheet: data.summary.sheet.clone(),
        file_sha256: data.sha256.clone(),
        r_version: String::new(),
        app_version: env!("CARGO_PKG_VERSION").into(),
        engine: ENGINE,
        ran_at: chrono::Utc::now().to_rfc3339(),
        said_by_one: vec![],
    };
    result.notes = overlapping_columns(data, req);
    result.notes.extend(rows_together(data, req));
    result.notes.extend(rows_repeat(data, req));
    result.notes.extend(answers_as_numbers(data, req));
    result.notes.extend(twin_items(data, req));
    if let Some(name) = &data.summary.weighted_by {
        if req.analysis != AnalysisKind::Weighted {
            result.notes.push(ResultNote {
                code: "file_weight".into(),
                detail: ResultLabel {
                    key: name.clone(),
                    names: vec![name.clone()],
                },
            });
        }
    }
    for [table, row, col, value] in raw {
        match table.as_str() {
            "_error" => {
                let names = more::part_names(data, req, &value)
                    .unwrap_or_else(|| resolve(data, constructs, &value).names);
                // A reason can carry numbers and no name, such as 4/3: four asked, three available.
                let numbers = value.split('/').all(|n| n.parse::<f64>().is_ok());
                let detail = match names.is_empty() && numbers {
                    true => value,
                    false => names.join(" - "),
                };
                return Err(CoreError::data(&row, detail));
            }
            "_note" => result.notes.push(ResultNote {
                code: row,
                detail: resolve(data, constructs, &value),
            }),
            "_seen" => add_seen(data, &mut result.factors, &row, &col, &value),
            "_n" => result.rows_used = value.parse().unwrap_or(0),
            "_r" => result.r_version = value,
            // R counts the rows it was given; people know the rows of their file.
            "growth_up" | "growth_down" => {
                let place = row.parse::<usize>().ok().and_then(|r| r.checked_sub(1));
                let number = place.and_then(|r| data.row_numbers.get(r));
                let row = number.map_or(row.clone(), |n| n.to_string());
                add_cell(
                    |r| ResultLabel {
                        key: r.to_string(),
                        names: vec![],
                    },
                    &mut result.tables,
                    [&table, &row, &col, &value],
                );
            }
            _ => {
                let (tables, table) = match table.strip_prefix("full/") {
                    Some(table) => (&mut result.printout, table),
                    None => (&mut result.tables, table.as_str()),
                };
                add_cell(
                    |r| resolve(data, constructs, r),
                    tables,
                    [table, &row, &col, &value],
                );
            }
        }
    }
    if matches!(
        req.analysis,
        AnalysisKind::AnswerSigns | AnalysisKind::Checkup | AnalysisKind::Raters
    ) {
        name_rows(data, &mut result.tables);
    }
    name_rows(data, &mut result.printout);
    let notes = result.notes.iter_mut().map(|n| &mut n.detail);
    more::name_parts(data, req, &mut result.tables, notes)?;
    // The rows have the names of the choices alone, so the question stands over them.
    if req.analysis == AnalysisKind::ManyChoices && req.more.task == "ticks" {
        if let Some((question, choices)) = more::shared_question(data, &req.variables) {
            let columns = choices.iter().map(|(key, _)| column_name(data, key));
            result.notes.push(ResultNote {
                code: "choices_of".into(),
                detail: ResultLabel {
                    key: question.clone(),
                    names: columns.collect(),
                },
            });
            result.outcome = Some(question);
        }
    }
    if matches!(
        req.analysis,
        AnalysisKind::Reliability | AnalysisKind::Steadiness
    ) {
        if let Some(name) = scale_of(data, &req.variables) {
            let rows = result.tables.iter_mut().flat_map(|t| &mut t.rows);
            for row in rows.filter(|r| r.label.key == "scale") {
                row.label.names = vec![name.clone()];
            }
        }
    }
    fill_rows(&mut result.tables);
    fill_rows(&mut result.printout);
    result.said_by_one = said_by_one(data, req, &result);
    Ok(result)
}

/// Only answers that the result names are kept, so that it does not take in answers that nobody sees in it.
fn said_by_one(
    data: &Dataset,
    req: &DataAnalysisRequest,
    result: &DataAnalysisResult,
) -> Vec<ResultLabel> {
    let labels = (result.tables.iter().chain(&result.printout))
        .flat_map(|t| {
            (t.subject.iter())
                .chain(&t.columns)
                .chain(t.rows.iter().map(|r| &r.label))
        })
        .chain(result.notes.iter().map(|n| &n.detail));
    let mut columns: BTreeSet<&str> = req.columns().map(String::as_str).collect();
    let mut named: BTreeSet<&str> = BTreeSet::new();
    for label in labels {
        let parts = label.key.split('|').filter_map(|p| p.split_once('='));
        columns.extend(parts.map(|(column, _)| column.trim_start_matches('~')));
        named.extend(label.names.iter().map(String::as_str));
    }
    for factor in &result.factors {
        columns.insert(&factor.key);
        named.extend(factor.groups.iter().map(|g| g.text.as_str()));
    }
    named.extend((result.question.iter()).flat_map(|q| [q.from.as_str(), q.to.as_str()]));
    named.extend((result.shake.iter()).flat_map(|s| s.focal.iter().map(String::as_str)));
    let value = |i: usize, row: usize| {
        let v = data.columns[i].values.get(row).copied().flatten()?;
        (!is_left_out(data, req, i, v)).then_some(v)
    };
    let rows = 0..data
        .columns
        .iter()
        .map(|c| c.values.len())
        .max()
        .unwrap_or(0);
    let asked: Vec<usize> = req.columns().filter_map(|key| data.index_of(key)).collect();
    // The people of the run, and those whom the analysis used, where these are others.
    let mut sets = vec![rows.collect::<Vec<usize>>()];
    let whole: Vec<usize> = (sets[0].iter().copied())
        .filter(|row| asked.iter().all(|i| value(*i, *row).is_some()))
        .collect();
    // An analysis that takes each column with its own gaps used other rows than these.
    // The one for missing answers sets both ways beside each other.
    if whole.len() == result.rows_used || req.analysis == AnalysisKind::MissingAnswers {
        sets.push(whole);
    }
    let factors = factors_of_model(data, req);
    let is_shaken = |key: &String| {
        req.shake.as_ref().is_some_and(|s| {
            s.debated.contains(key) || req.model.as_ref().is_some_and(|m| m.focal == *key)
        })
    };
    if req.analysis == AnalysisKind::Growth {
        // Whoever was measured once takes part.
        let times: Vec<usize> = (req.variables.iter())
            .filter_map(|key| data.index_of(key))
            .collect();
        let takes_part = |row: &usize| {
            times.iter().any(|i| value(*i, *row).is_some())
                && factors.iter().all(|i| value(*i, *row).is_some())
        };
        sets.push(sets[0].iter().copied().filter(takes_part).collect());
    }
    // Each of them is a part of the longer ones.
    sets.sort_by_key(Vec::len);
    sets.dedup_by_key(|rows| rows.len());
    let mut found = vec![];
    for (i, column) in data.summary.columns.iter().enumerate() {
        if !columns.contains(column.key.as_str()) {
            continue;
        }
        let mut alone: BTreeSet<u64> = BTreeSet::new();
        for rows in &sets {
            let mut people: BTreeMap<u64, usize> = BTreeMap::new();
            for v in rows.iter().filter_map(|row| value(i, *row)) {
                *people.entry((v + 0.0).to_bits()).or_default() += 1;
            }
            alone.extend(people.iter().filter(|(_, n)| **n == 1).map(|(v, _)| *v));
        }
        let alone = (alone.into_iter())
            .map(|v| data.value_text(i, f64::from_bits(v)))
            .filter(|text| named.contains(text.as_str()));
        found.extend(alone.map(|text| ResultLabel {
            key: column.key.clone(),
            names: vec![text],
        }));
    }
    let entry = |key: String| ResultLabel { key, names: vec![] };
    // Says that these were counted: a result of an older version does not know.
    found.push(entry("|".into()));
    let mut keys: BTreeSet<String> = BTreeSet::new();
    if matches!(
        req.analysis,
        AnalysisKind::Correlation | AnalysisKind::Partial
    ) {
        found.extend(alone_in_pairs(data, req, &factors).into_iter().map(entry));
        return found;
    }
    for rows in &sets {
        let mut columns: Vec<(usize, Vec<Option<u32>>)> = vec![];
        for &i in &factors {
            let mut codes: BTreeMap<u64, u32> = BTreeMap::new();
            let answers: Vec<Option<u32>> = (rows.iter())
                .map(|row| {
                    let next = u32::try_from(codes.len()).ok()?;
                    Some(
                        *codes
                            .entry((value(i, *row)? + 0.0).to_bits())
                            .or_insert(next),
                    )
                })
                .collect();
            let column = &data.summary.columns[i];
            let is_text = column.kind == ColumnKind::Text || req.categories.contains(&column.key);
            // An amount with two values says the same as two groups.
            if codes.len() < 2 || (!is_text && codes.len() > 2) {
                continue;
            }
            let mut people = vec![0; codes.len()];
            for code in answers.iter().flatten() {
                people[*code as usize] += 1;
            }
            // A shaken result does not name the groups of its factors, so such a column is named like an amount.
            let is_named = is_text && !is_shaken(&column.key);
            if !is_named && people.contains(&1) {
                keys.insert(format!("{}|", column.key));
            }
            columns.push((i, answers));
        }
        // The first two are those of a moderation, which has a number for each pair of their answers.
        let is_each = req.analysis == AnalysisKind::Moderation
            && (columns.iter().map(|(i, _)| *i).take(2)).eq(factors.iter().copied().take(2));
        let people = (0..rows.len()).filter_map(|n| columns.iter().map(|(_, a)| a[n]).collect());
        for set in tied_by_one(people, columns.len(), is_each) {
            let names = set
                .iter()
                .map(|n| data.summary.columns[columns[*n].0].key.as_str());
            keys.insert(names.collect::<Vec<_>>().join("|"));
        }
    }
    found.extend(keys.into_iter().map(entry));
    found
}

/// The columns of a correlation or a partial correlation whose coefficients together say what one person scored.
///
/// A coefficient, the averages and the spreads give, for each other column, a sum over the scores in which everybody
/// has a known weight. Such sums can be added up. Where some of them come to the score of one person alone, the columns
/// that they are of are named here: one that this person holds alone, several that this person ties together, two
/// amounts that differ for this person only, or a column and its copy with one gap. What is left is looked at again.
fn alone_in_pairs(
    data: &Dataset,
    req: &DataAnalysisRequest,
    columns: &[usize],
) -> BTreeSet<String> {
    let value = |i: usize, row: usize| {
        let v = data.columns[i].values.get(row).copied().flatten()?;
        (!is_left_out(data, req, i, v)).then_some(v + 0.0)
    };
    let rows = (columns.iter().map(|i| data.columns[*i].values.len()))
        .max()
        .unwrap_or(0);
    let is_whole = req.complete_rows || req.analysis == AnalysisKind::Partial;
    let whole: Vec<usize> = (0..rows)
        .filter(|row| !is_whole || columns.iter().all(|i| value(*i, *row).is_some()))
        .collect();
    // The weights that the sums of these columns give to the people who have the score.
    let weights = |others: &[usize], people: &[usize]| -> Vec<(usize, Vec<u64>)> {
        let mut lines = vec![(usize::MAX, vec![1; people.len()])];
        for &i in others {
            let own: Vec<Option<f64>> = people.iter().map(|row| value(i, *row)).collect();
            let column = &data.summary.columns[i];
            if column.kind == ColumnKind::Text || req.categories.contains(&column.key) {
                // Each group has a weight of its own.
                let groups: BTreeSet<u64> = own.iter().flatten().map(|v| v.to_bits()).collect();
                for group in groups {
                    let is_in = |v: &Option<f64>| v.map(|v| f64::from(v.to_bits() == group));
                    lines.push((i, weights_of(&own.iter().map(is_in).collect::<Vec<_>>())));
                }
            } else if req.method == CorrelationMethod::Pearson {
                lines.push((i, weights_of(&own)));
            } else {
                lines.push((i, weights_of(&ranks_of(&own))));
            }
        }
        lines
    };
    // All sums together, and those that are over the same people who are not all who have the score: there the
    // average of these people belongs to the coefficients too.
    let single = |others: &[usize], people: &[usize]| {
        let mut found = single_people(weights(others, people));
        let mut alike: BTreeMap<Vec<usize>, Vec<usize>> = BTreeMap::new();
        for &i in others {
            let both: Vec<usize> = (people.iter().copied())
                .filter(|row| value(i, *row).is_some())
                .collect();
            if both.len() < people.len() {
                alike.entry(both).or_default().push(i);
            }
        }
        for (both, others) in alike {
            found.extend(single_people(weights(&others, &both)));
        }
        found
    };
    let held: Vec<&String> = (req.further.others.iter())
        .filter(|_| req.analysis == AnalysisKind::Partial)
        .collect();
    let mut keys = BTreeSet::new();
    let mut left = columns.to_vec();
    loop {
        let mut found: BTreeSet<Vec<usize>> = BTreeSet::new();
        // The scores that the same people have. Sums that give nobody away do not when there are fewer of them.
        let mut scores: BTreeMap<Vec<usize>, Vec<usize>> = BTreeMap::new();
        for &score in &left {
            // Nothing is said of the scores of what is held constant.
            if held
                .iter()
                .any(|key| **key == data.summary.columns[score].key)
            {
                continue;
            }
            let people = (whole.iter().copied())
                .filter(|row| value(score, *row).is_some())
                .collect();
            scores.entry(people).or_default().push(score);
        }
        for (people, scores) in &scores {
            if scores.len() > 1 && single(&left, people).is_empty() {
                continue;
            }
            for score in scores {
                let others: Vec<usize> = left.iter().copied().filter(|i| i != score).collect();
                found.extend(single(&others, people));
            }
        }
        if found.is_empty() {
            return keys;
        }
        for set in found {
            left.retain(|i| !set.contains(i));
            let names: Vec<&str> = (set.iter())
                .map(|i| data.summary.columns[*i].key.as_str())
                .collect();
            keys.insert(if names.len() == 1 {
                format!("{}|", names[0])
            } else {
                names.join("|")
            });
        }
    }
}

const PRIME: u64 = 2_147_483_647;

/// How far each person is from the average of a column, times the number of people, modulo a prime, so that nothing is
/// rounded. Whoever has a gap has no weight.
fn weights_of(own: &[Option<f64>]) -> Vec<u64> {
    // A whole number for each value, with as many decimals as fit. Where these do not hold the values, as in an average
    // of three, the parts of an average of up to 16 items come before them: 720,720 can be divided by all these numbers.
    // The columns need no common scale.
    let highest = own
        .iter()
        .flatten()
        .fold(1e-9_f64, |max, v| max.max(v.abs()));
    let decimals = |parts: f64| {
        parts * 10_f64.powi((2_f64.powi(48) / (highest * parts)).log10().floor() as i32)
    };
    let is_held = own.iter().flatten().all(|v| {
        let whole = v * decimals(1.0);
        (whole - whole.round()).abs() < 0.05
    });
    let times = decimals(if is_held || highest >= 3e8 {
        1.0
    } else {
        720_720.0
    });
    let whole = |v: f64| (v * times).round().rem_euclid(PRIME as f64) as u64;
    let own: Vec<Option<u64>> = own.iter().map(|v| v.map(whole)).collect();
    let people = own.iter().flatten().count() as u64;
    let sum = own.iter().flatten().fold(0, |sum, v| (sum + v) % PRIME);
    (own.iter())
        .map(|v| v.map_or(0, |v| (v * people + PRIME - sum) % PRIME))
        .collect()
}

/// Twice the rank of each value, so that those who share one have a whole number too.
fn ranks_of(own: &[Option<f64>]) -> Vec<Option<f64>> {
    let mut sorted: Vec<f64> = own.iter().flatten().copied().collect();
    sorted.sort_by(f64::total_cmp);
    let rank = |v: f64| sorted.partition_point(|o| *o < v) + sorted.partition_point(|o| *o <= v);
    own.iter().map(|v| v.map(|v| rank(v) as f64)).collect()
}

/// The sums that add up to one person alone, each as the columns that they are of. A line has the weight of each person
/// in one sum. In lines that are reduced, each has a person of its own whom no other line holds, so that such a sum is
/// one of them.
fn single_people(lines: Vec<(usize, Vec<u64>)>) -> BTreeSet<Vec<usize>> {
    let columns: Vec<usize> = lines.iter().map(|(i, _)| *i).collect();
    let take = |line: &mut [u64], from: &[u64], times: u64| {
        for (v, f) in line.iter_mut().zip(from) {
            *v = (*v + (PRIME - times) * f) % PRIME;
        }
    };
    let mut reduced: Vec<(usize, Vec<u64>, Vec<u64>)> = vec![];
    for (n, (_, mut line)) in lines.into_iter().enumerate() {
        let mut of = vec![0; columns.len()];
        of[n] = 1;
        for (own, other, others) in &reduced {
            let times = line[*own];
            if times != 0 {
                take(&mut line, other, times);
                take(&mut of, others, times);
            }
        }
        let Some(own) = line.iter().position(|v| *v != 0) else {
            continue;
        };
        let inverse = power(line[own], PRIME - 2, PRIME);
        for v in line.iter_mut().chain(&mut of) {
            *v = *v * inverse % PRIME;
        }
        for (_, other, others) in &mut reduced {
            let times = other[own];
            if times != 0 {
                take(other, &line, times);
                take(others, &of, times);
            }
        }
        reduced.push((own, line, of));
    }
    (reduced.iter())
        .filter(|(_, line, _)| line.iter().filter(|v| **v != 0).count() == 1)
        .map(|(_, _, of)| {
            let used = columns.iter().zip(of).filter(|(_, times)| **times != 0);
            let set: BTreeSet<usize> = used.map(|(i, _)| *i).filter(|i| *i != usize::MAX).collect();
            set.into_iter().collect()
        })
        .filter(|set: &Vec<usize>| !set.is_empty())
        .collect()
}

/// The columns that a model adds up, or whose relationships together say the same as a model. The two of a moderation come first.
fn factors_of_model(data: &Dataset, req: &DataAnalysisRequest) -> Vec<usize> {
    use AnalysisKind::{
        Agreement, Ask, Blocks, Checkup, Correlation, Counts, Factorial, Growth, Importance,
        Logistic, ManyAnswers, Mediation, MissingAnswers, Moderation, Nested, PairLinks, Partial,
        Regression, Shake, Turning, Waiting,
    };
    if !matches!(
        req.analysis,
        Regression
            | Mediation
            | Moderation
            | AnalysisKind::CauseMap
            | Agreement
            | Importance
            | Turning
            | Logistic
            | ManyAnswers
            | Factorial
            | Ask
            | Shake
            | Checkup
            | Nested
            | Growth
            | MissingAnswers
            | Blocks
            | Counts
            | Waiting
            | PairLinks
            | Correlation
            | Partial
    ) {
        return vec![];
    }
    let factors = (req.model.iter())
        .flat_map(|m| std::iter::once(&m.focal).chain(&m.moderator))
        .chain(req.variables.iter().filter(|_| req.analysis != Growth))
        .chain(req.group.iter().filter(|_| req.analysis != Nested))
        .chain(&req.second)
        .chain(req.map.iter().flat_map(|m| m.columns()))
        // That of the second person of a pair is a result too.
        .chain((req.further.others.iter()).filter(|_| req.analysis != PairLinks))
        .filter(|key| Some(*key) != req.outcome.as_ref());
    let mut found = vec![];
    for key in factors {
        if let Some(i) = data.index_of(key).filter(|i| !found.contains(i)) {
            found.push(i);
        }
    }
    found
}

/// The groupings, by place, that one person alone ties together, such as the only one of the laboratory on the night
/// shift: the numbers of these groups add up to exactly what this person scored. `people`: the answers of each.
/// `each`: the model has a number for every pair of the first two, which fits whoever is alone in one.
fn tied_by_one(
    people: impl Iterator<Item = Vec<u32>>,
    groupings: usize,
    each: bool,
) -> Vec<Vec<usize>> {
    if groupings < 2 {
        return vec![];
    }
    let mut counts: BTreeMap<Vec<u32>, usize> = BTreeMap::new();
    for answers in people {
        *counts.entry(answers).or_default() += 1;
    }
    let part = |answers: &[u32], set: &[usize]| set.iter().map(|n| answers[*n]).collect::<Vec<_>>();
    let counted_for = |a: usize, b: usize| {
        let mut own: BTreeMap<(u32, u32), usize> = BTreeMap::new();
        for (answers, n) in &counts {
            *own.entry((answers[a], answers[b])).or_default() += n;
        }
        without_single_answers(own.into_iter().map(|((a, b), n)| (vec![a, b], n)).collect())
    };
    let mut found = vec![];
    if each && counted_for(0, 1).values().any(|n| *n == 1) {
        found.push(vec![0, 1]);
    }
    // Whoever ties two groupings together also does it beside others. Each two are looked at, because an analysis can
    // have models without some of the columns.
    let all: Vec<usize> = (0..groupings).collect();
    let mut alone = only_links(&without_single_answers(counts.clone()));
    for a in 0..groupings {
        for b in a + 1..groupings {
            let pair = only_links(&counted_for(a, b));
            if !pair.is_empty() {
                alone.retain(|answers| !pair.contains(&part(answers, &[a, b])));
                if !found.contains(&vec![a, b]) {
                    found.push(vec![a, b]);
                }
            }
        }
    }
    if !alone.is_empty() {
        found.push(all);
    }
    found
}

/// Whoever gave an answer alone is known by that answer, and has a number of the model for themselves.
fn without_single_answers(mut counts: BTreeMap<Vec<u32>, usize>) -> BTreeMap<Vec<u32>, usize> {
    let mut given: BTreeMap<(usize, u32), usize> = BTreeMap::new();
    for (answers, n) in &counts {
        for answer in answers.iter().copied().enumerate() {
            *given.entry(answer).or_default() += n;
        }
    }
    counts.retain(|answers, _| answers.iter().copied().enumerate().all(|a| given[&a] > 1));
    counts
}

/// The combinations of one person that no sum of the other combinations gives, where each is a line with 1 for
/// everybody and for each of its answers. The numbers are whole ones modulo a prime, so that nothing is rounded.
fn only_links(counts: &BTreeMap<Vec<u32>, usize>) -> BTreeSet<Vec<u32>> {
    if !counts.values().any(|n| *n == 1) {
        return BTreeSet::new();
    }
    let mut places: BTreeMap<(usize, u32), usize> = BTreeMap::new();
    // Whoever brings a new answer comes first, because such a line depends on none before it.
    let (mut order, mut rest) = (vec![], vec![]);
    for answers in counts.keys() {
        let known = places.len();
        for answer in answers.iter().copied().enumerate() {
            let next = places.len() + 1;
            places.entry(answer).or_insert(next);
        }
        let at = if places.len() > known {
            &mut order
        } else {
            &mut rest
        };
        at.push(answers);
    }
    let brought = order.len();
    order.append(&mut rest);
    let width = places.len() + 1;
    let groupings = counts.keys().next().map_or(0, Vec::len);
    // No more lines than this can be independent.
    let most = width - groupings;
    let take = |line: &mut [u64], from: &[u64], times: u64| {
        for (v, f) in line.iter_mut().zip(from) {
            *v = (*v + (PRIME - times) * f) % PRIME;
        }
    };
    // Independent lines, reduced, with the sum of combinations that each one is.
    let mut lines: Vec<(usize, Vec<u64>, Vec<u64>)> = vec![];
    let mut independent: Vec<&Vec<u32>> = vec![];
    // All others together, each a chance number of times. A combination that is in one of them is in this sum.
    let mut others = vec![0; width];
    let mut chance = 48_271;
    let mut next_chance = move || {
        chance = chance * 48_271 % PRIME;
        chance
    };
    // A chance number for each place, with which every line so far comes to nothing. So does each sum of them, and
    // no other line, but for one time in two thousand million.
    let mut nothing: Vec<u64> = vec![];
    for (n, answers) in order.into_iter().enumerate() {
        let at = std::iter::once(0).chain(answers.iter().copied().enumerate().map(|a| places[&a]));
        if n >= brought && nothing.is_empty() {
            nothing = (0..width).map(|_| next_chance()).collect();
            for (pivot, own, _) in lines.iter().rev() {
                nothing[*pivot] = 0;
                let sum = (own.iter().zip(&nothing)).fold(0, |sum, (a, b)| (sum + a * b) % PRIME);
                nothing[*pivot] = (PRIME - sum) % PRIME;
            }
        }
        if n >= brought && at.clone().map(|i| nothing[i]).sum::<u64>() % PRIME == 0 {
            let times = next_chance();
            at.for_each(|i| others[i] = (others[i] + times) % PRIME);
            continue;
        }
        let mut line = vec![0; width];
        at.for_each(|i| line[i] = 1);
        let mut sum = vec![0; most];
        sum[lines.len()] = 1;
        for (pivot, own, of) in &lines {
            let times = line[*pivot];
            if times != 0 {
                take(&mut line, own, times);
                take(&mut sum, of, times);
            }
        }
        // There is one, because the line is no sum of those before it.
        let Some(pivot) = line.iter().position(|v| *v != 0) else {
            continue;
        };
        let inverse = power(line[pivot], PRIME - 2, PRIME);
        for v in line.iter_mut().chain(&mut sum) {
            *v = *v * inverse % PRIME;
        }
        lines.push((pivot, line, sum));
        independent.push(answers);
        nothing.clear();
    }
    let mut used = vec![0; most];
    for (pivot, own, of) in &lines {
        let times = others[*pivot];
        if times != 0 {
            take(&mut others, own, times);
            take(&mut used, of, times);
        }
    }
    (independent.into_iter().zip(used))
        .filter(|(answers, times)| *times == 0 && counts[*answers] == 1)
        .map(|(answers, _)| answers.clone())
        .collect()
}

fn power(mut base: u64, mut times: u64, modulo: u64) -> u64 {
    let mut result = 1;
    while times > 0 {
        if times % 2 == 1 {
            result = result * base % modulo;
        }
        base = base * base % modulo;
        times /= 2;
    }
    result
}

/// The axis that has exactly these items, so that a check of its reliability can carry its name.
fn scale_of(data: &Dataset, items: &[String]) -> Option<String> {
    let columns = data.summary.columns.iter();
    let mut found = columns.filter(|c| match &c.origin {
        Some(Origin::Score { items: own, .. }) => {
            own.len() == items.len() && own.iter().all(|i| items.contains(i))
        }
        _ => false,
    });
    found.next().map(|c| c.name.clone())
}

/// The rows of the file that this run does without: single people, and everybody outside its group.
fn rows_left_out(data: &Dataset, req: &DataAnalysisRequest) -> CoreResult<Vec<usize>> {
    let mut rows = req.leave_out.clone();
    if let Some(only) = &req.only {
        rows.extend(rows_outside(data, only)?);
    }
    rows.sort_unstable();
    rows.dedup();
    Ok(rows)
}

/// The data for this run when it is not the open data itself: without some people, or with people in
/// the rows instead of pairs of them. The person's decisions are replayed, so scores are right too.
fn data_of_this_run(data: &Dataset, req: &DataAnalysisRequest) -> CoreResult<Option<Dataset>> {
    let pairs_apart = req.analysis == AnalysisKind::AnswerSigns && data.summary.joined.is_some();
    let without = rows_left_out(data, req)?;
    if without.is_empty() && !pairs_apart {
        return Ok(None);
    }
    let base = data.base.clone().unwrap_or_else(|| Arc::new(data.clone()));
    let mut preparation = data.preparation.clone();
    if !without.is_empty() {
        preparation.excluded.push(Exclusion::Rows { rows: without });
    }
    if pairs_apart {
        preparation.joined = None;
    }
    prepare(&base, &preparation).map(Some)
}

/// R counts the rows it was given; people look them up in their file.
fn name_rows(data: &Dataset, tables: &mut [ResultTable]) {
    for row in tables.iter_mut().flat_map(|t| &mut t.rows) {
        let place = row.label.key.strip_prefix("row");
        if let Some(number) = place
            .and_then(|n| n.parse::<usize>().ok())
            .and_then(|n| data.row_numbers.get(n.checked_sub(1)?))
        {
            row.label.key = format!("row{number}");
        }
    }
}

pub(crate) fn fill_rows(tables: &mut [ResultTable]) {
    for table in tables {
        for row in &mut table.rows {
            row.cells.resize(table.columns.len(), None);
        }
    }
}

fn column_name(data: &Dataset, key: &str) -> String {
    data.index_of(key)
        .map(|i| data.result_name(i).to_string())
        .unwrap_or_default()
}

fn named_shake(data: &Dataset, shake: &Shake) -> Shake {
    Shake {
        base: shake.base,
        focal: (shake.focal.iter())
            .flat_map(|f| match f.split_once('=') {
                Some((key, _)) => {
                    let group = resolve(data, &[], f).names;
                    std::iter::once(column_name(data, key))
                        .chain(group)
                        .collect()
                }
                None => vec![column_name(data, f)],
            })
            .collect(),
        debated: (shake.debated.iter())
            .map(|k| column_name(data, k))
            .collect(),
        reason: shake.reason.trim().to_string(),
    }
}

fn named_question(data: &Dataset, req: &DataAnalysisRequest, q: &Question) -> NamedQuestion {
    let text = |value| {
        data.index_of(&q.factor)
            .map(|i| data.value_text(i, value))
            .unwrap_or_default()
    };
    NamedQuestion {
        factor: column_name(data, &q.factor),
        from: text(q.from),
        to: text(q.to),
        matters: q.matters,
        groups: req.categories.contains(&q.factor)
            || data
                .index_of(&q.factor)
                .is_some_and(|i| data.summary.columns[i].kind == ColumnKind::Text),
        others: (req.variables.iter())
            .filter(|v| **v != q.factor)
            .map(|v| column_name(data, v))
            .collect(),
    }
}

fn add_seen(data: &Dataset, factors: &mut Vec<Factor>, key: &str, col: &str, value: &str) {
    let (Some(i), Ok(value)) = (data.index_of(key), value.parse::<f64>()) else {
        return;
    };
    if factors.last().is_none_or(|f| f.key != key) {
        factors.push(Factor {
            key: key.to_string(),
            name: data.result_name(i).to_string(),
            range: None,
            groups: vec![],
        });
    }
    let factor = factors.last_mut().expect("just pushed");
    match ["min", "q1", "q3", "max"].iter().position(|c| *c == col) {
        Some(at) => factor.range.get_or_insert([value; 4])[at] = value,
        None => factor.groups.push(FactorGroup {
            value,
            text: data.value_text(i, value),
        }),
    }
}

pub(crate) fn add_cell(
    label: impl Fn(&str) -> ResultLabel,
    tables: &mut Vec<ResultTable>,
    [table, row, col, value]: [&str; 4],
) {
    // R writes a table row by row, so the place is nearly always the last one.
    let t = match tables.iter().rposition(|t| {
        t.id == table
            || t.subject
                .as_ref()
                .is_some_and(|s| table == format!("{}:{}", t.id, s.key))
    }) {
        Some(i) => &mut tables[i],
        None => {
            let (id, subject) = match table.split_once(':') {
                Some((id, key)) => (id, Some(label(key))),
                None => (table, None),
            };
            tables.push(ResultTable {
                id: id.to_string(),
                subject,
                columns: vec![],
                rows: vec![],
            });
            tables.last_mut().expect("just pushed")
        }
    };
    let c = match t.columns.iter().position(|c| c.key == col) {
        Some(c) => c,
        None => {
            t.columns.push(label(col));
            t.columns.len() - 1
        }
    };
    let r = match t.rows.iter().rposition(|r| r.label.key == row) {
        Some(r) => r,
        None => {
            t.rows.push(ResultRow {
                label: label(row),
                cells: vec![],
            });
            t.rows.len() - 1
        }
    };
    let cells = &mut t.rows[r].cells;
    if cells.len() <= c {
        cells.resize(c + 1, None);
    }
    cells[c] = value.parse::<f64>().ok().filter(|v| v.is_finite());
}

#[cfg(test)]
mod tied_tests {
    use super::{tied_by_one, without_single_answers};
    use std::collections::BTreeMap;

    /// The rank by elimination, over a second prime.
    fn rank(lines: &[Vec<u32>]) -> usize {
        const P: i64 = 1_000_003;
        let mut rows: Vec<Vec<i64>> = (lines.iter())
            .map(|a| {
                let own = a
                    .iter()
                    .flat_map(|x| (0..4).map(move |v| i64::from(v == *x)));
                std::iter::once(1).chain(own).collect()
            })
            .collect();
        let mut rank = 0;
        for c in 0..rows.first().map_or(0, Vec::len) {
            let Some(at) = (rank..rows.len()).find(|r| rows[*r][c] != 0) else {
                continue;
            };
            rows.swap(rank, at);
            let pivot = rows[rank].clone();
            for row in rows.iter_mut().skip(rank + 1) {
                let times = row[c];
                for (v, p) in row.iter_mut().zip(&pivot) {
                    *v = (*v * pivot[c] - p * times).rem_euclid(P);
                }
            }
            rank += 1;
        }
        rank
    }

    #[test]
    fn whoever_alone_ties_groupings_is_whoever_lowers_the_rank() {
        let mut seed = 7u32;
        let mut next = |n: u32| {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (seed >> 8) % n
        };
        let (mut ties, mut none) = (0, 0);
        for _ in 0..3000 {
            let (groupings, answers) = (2 + next(3) as usize, 2 + next(3));
            let some: Vec<Vec<u32>> = (0..3 + next(6))
                .map(|_| (0..groupings).map(|_| next(answers)).collect())
                .collect();
            let people: Vec<Vec<u32>> = (some.iter())
                .flat_map(|a| vec![a.clone(); 1 + next(2) as usize])
                .collect();
            let by_rank = |set: &[usize]| {
                let mut counts: BTreeMap<Vec<u32>, usize> = BTreeMap::new();
                for a in &people {
                    *counts
                        .entry(set.iter().map(|n| a[*n]).collect())
                        .or_default() += 1;
                }
                let counts = without_single_answers(counts);
                let all: Vec<Vec<u32>> = counts.keys().cloned().collect();
                all.iter().any(|one| {
                    let others: Vec<_> = all.iter().filter(|a| *a != one).cloned().collect();
                    counts[one] == 1 && rank(&others) < rank(&all)
                })
            };
            let found = tied_by_one(people.iter().cloned(), groupings, false);
            for a in 0..groupings {
                for b in a + 1..groupings {
                    assert_eq!(found.contains(&vec![a, b]), by_rank(&[a, b]), "{people:?}");
                }
            }
            let all: Vec<usize> = (0..groupings).collect();
            if by_rank(&all) {
                assert!(!found.is_empty(), "{people:?}");
                ties += 1;
            } else {
                assert!(groupings == 2 || !found.contains(&all), "{people:?}");
                none += 1;
            }
        }
        assert!(ties > 200 && none > 200, "{ties} {none}");
    }
}
