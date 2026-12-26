//! Which items of an axis seem to run against the others, so that the person can be asked about them.
//! It only points. The analyses are calculated by R, after the person has answered.

use crate::dataset::Dataset;
use std::collections::BTreeMap;

/// Fewer items, or fewer people who answered both, tell nothing about a direction.
const MIN_ITEMS: usize = 3;
const MIN_PEOPLE: usize = 10;
/// An item that is hardly linked to the rest has no direction. A guidance limit of the app.
const CLEAR: f64 = 0.15;

/// For each axis of the preparation, its items that go down when the others go up.
pub fn against(data: &Dataset) -> BTreeMap<String, Vec<String>> {
    let mut found = BTreeMap::new();
    for axis in &data.preparation.axes {
        let columns: Vec<&[Option<f64>]> = axis
            .items
            .iter()
            .filter_map(|k| data.index_of(k).map(|i| data.columns[i].values.as_slice()))
            .collect();
        if columns.len() != axis.items.len() || columns.len() < MIN_ITEMS {
            continue;
        }
        let items: Vec<String> = opposite(&columns)
            .into_iter()
            .map(|i| axis.items[i].clone())
            .collect();
        if !items.is_empty() {
            found.insert(axis.key.clone(), items);
        }
    }
    found
}

/// Turns the item that fits the others least until every one fits, and returns the smaller side.
fn opposite(columns: &[&[Option<f64>]]) -> Vec<usize> {
    let n = columns.len();
    let links: Vec<Vec<f64>> = (0..n)
        .map(|i| {
            (0..n)
                .map(|j| {
                    if i == j {
                        0.0
                    } else {
                        link(columns[i], columns[j])
                    }
                })
                .collect()
        })
        .collect();
    let mut sign = vec![1.0; n];
    let fit = |sign: &[f64], i: usize| -> f64 {
        (0..n).map(|j| sign[i] * sign[j] * links[i][j]).sum::<f64>() / (n - 1) as f64
    };
    // Each turn makes the sum of all links larger, so this ends; the limit is only a guard.
    for _ in 0..n * n {
        let worst = (0..n).min_by(|a, b| fit(&sign, *a).total_cmp(&fit(&sign, *b)));
        match worst {
            Some(i) if fit(&sign, i) < -1e-9 => sign[i] = -sign[i],
            _ => break,
        }
    }
    let side = |s: f64| (0..n).filter(|i| sign[*i] == s).collect::<Vec<_>>();
    let (up, down) = (side(1.0), side(-1.0));
    // With two equal sides nobody can say which one is the reversed.
    if up.len() == down.len() {
        return vec![];
    }
    let fewer = if up.len() < down.len() { up } else { down };
    fewer
        .into_iter()
        .filter(|i| fit(&sign, *i) >= CLEAR)
        .collect()
}

/// The correlation of two items over the people who answered both; 0 when it cannot be told.
fn link(a: &[Option<f64>], b: &[Option<f64>]) -> f64 {
    let both: Vec<(f64, f64)> = a
        .iter()
        .zip(b)
        .filter_map(|(x, y)| Some(((*x)?, (*y)?)))
        .collect();
    if both.len() < MIN_PEOPLE {
        return 0.0;
    }
    let n = both.len() as f64;
    let (ma, mb) = (
        both.iter().map(|p| p.0).sum::<f64>() / n,
        both.iter().map(|p| p.1).sum::<f64>() / n,
    );
    let (mut sab, mut saa, mut sbb) = (0.0, 0.0, 0.0);
    for (x, y) in both {
        sab += (x - ma) * (y - mb);
        saa += (x - ma).powi(2);
        sbb += (y - mb).powi(2);
    }
    if saa * sbb <= 0.0 {
        return 0.0;
    }
    sab / (saa * sbb).sqrt()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Answers from 1 to 5 around a level that differs from person to person.
    fn item(turned: bool, noise: usize) -> Vec<Option<f64>> {
        (0..40)
            .map(|p| {
                let level = (p % 5) as f64 + 1.0;
                let shaken = if noise > 0 && p % noise == 0 {
                    3.0
                } else {
                    level
                };
                Some(if turned { 6.0 - shaken } else { shaken })
            })
            .collect()
    }
    fn found(items: &[Vec<Option<f64>>]) -> Vec<usize> {
        opposite(&items.iter().map(Vec::as_slice).collect::<Vec<_>>())
    }

    #[test]
    fn the_smaller_side_is_the_one_to_ask_about() {
        assert_eq!(
            found(&[
                item(false, 0),
                item(false, 7),
                item(true, 6),
                item(false, 9)
            ]),
            [2]
        );
        assert_eq!(found(&[item(true, 0), item(true, 7), item(false, 6)]), [2]);
        assert!(found(&[item(false, 0), item(false, 7), item(false, 6)]).is_empty());
    }

    #[test]
    fn two_equal_sides_and_an_item_without_a_link_say_nothing() {
        assert!(found(&[item(false, 0), item(true, 7), item(true, 6), item(false, 9)]).is_empty());
        // Its answers have nothing to do with the level.
        let alone: Vec<_> = (0..40).map(|p| Some((p / 8) as f64 + 1.0)).collect();
        assert!(found(&[item(false, 0), item(false, 7), item(false, 6), alone]).is_empty());
        let empty = vec![None; 40];
        assert!(found(&[item(false, 0), item(false, 7), empty]).is_empty());
    }
}
