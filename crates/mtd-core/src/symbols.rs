//! Normalising ticker symbols the user types into settings.
//!
//! The mini ticker shows USDT-margined perpetuals, which have the same names on Binance USD-M and
//! Bybit linear (`BTCUSDT`, `ETHUSDT`, …). Users type `btc`, `BTC/USDT`, `eth-usdt` or `SOLUSDT`; all
//! of them end up as the exchange symbol.

/// Most symbols the ticker window shows at once.
pub const MAX_SYMBOLS: usize = 6;

/// The list used on first start.
pub fn default_symbols() -> Vec<String> {
    ["BTCUSDT", "ETHUSDT", "SOLUSDT", "HYPEUSDT"]
        .iter()
        .map(|s| s.to_string())
        .collect()
}

/// Turn user input into an exchange symbol, or `None` if it cannot be one.
pub fn normalize_symbol(raw: &str) -> Option<String> {
    let mut s: String = raw
        .trim()
        .chars()
        .filter(|c| !matches!(c, '/' | '-' | '_' | ' '))
        .map(|c| c.to_ascii_uppercase())
        .collect();
    if s.ends_with("PERP") {
        s.truncate(s.len() - 4);
    }
    if !s.chars().all(|c| c.is_ascii_alphanumeric()) || s.is_empty() {
        return None;
    }
    if !s.ends_with("USDT") {
        s.push_str("USDT");
    }
    let base = &s[..s.len() - 4];
    if base.len() < 2 || base.len() > 16 {
        return None;
    }
    Some(s)
}

/// Normalise a list: drop invalid entries and duplicates, keep order, cap at [`MAX_SYMBOLS`].
/// Returns the clean list and the entries that were dropped as invalid.
pub fn normalize_list(raw: &[String]) -> (Vec<String>, Vec<String>) {
    let mut out: Vec<String> = Vec::new();
    let mut rejected = Vec::new();
    for item in raw {
        match normalize_symbol(item) {
            Some(s) if !out.contains(&s) => out.push(s),
            Some(_) => {}
            None => rejected.push(item.clone()),
        }
    }
    out.truncate(MAX_SYMBOLS);
    (out, rejected)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalises_common_spellings() {
        for raw in [
            "btc",
            "BTC",
            "btc/usdt",
            "BTC-USDT",
            " btcusdt ",
            "BTCUSDT-PERP",
            "btc_usdt",
        ] {
            assert_eq!(normalize_symbol(raw).as_deref(), Some("BTCUSDT"), "{raw}");
        }
        assert_eq!(normalize_symbol("1000pepe").as_deref(), Some("1000PEPEUSDT"));
    }

    #[test]
    fn rejects_garbage() {
        for raw in [
            "",
            "  ",
            "b",
            "<script>",
            "BTC.USDT",
            "ä",
            "USDT",
            &"X".repeat(30),
        ] {
            assert_eq!(normalize_symbol(raw), None, "{raw}");
        }
    }

    #[test]
    fn list_dedupes_caps_and_reports_rejects() {
        let raw: Vec<String> = ["btc", "BTCUSDT", "eth", "??", "sol", "hype", "xrp", "doge", "ada"]
            .iter()
            .map(|s| s.to_string())
            .collect();
        let (clean, rejected) = normalize_list(&raw);
        assert_eq!(
            clean,
            vec!["BTCUSDT", "ETHUSDT", "SOLUSDT", "HYPEUSDT", "XRPUSDT", "DOGEUSDT"]
        );
        assert_eq!(rejected, vec!["??".to_string()]);
    }
}
