use std::{collections::HashSet, time::Duration};

use chrono::{TimeDelta, Utc};
use reqwest::{Client, Url};
use serde::Deserialize;
use serde_json::Value;

const REPORTS_URL: &str = "https://mping.ou.edu/mping/api/v2/reports";

fn token() -> Option<String> {
    std::env::var("NIMBUS_MPING_TOKEN")
        .ok()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}

#[tauri::command]
pub fn mping_enabled() -> bool {
    token().is_some()
}

#[derive(Deserialize)]
struct ReportsPage {
    results: Vec<Value>,
    next: Option<String>,
}

#[tauri::command]
pub async fn fetch_mping_reports(lat: f64, lon: f64) -> Result<Vec<Value>, String> {
    let key = token().ok_or("mPING is not configured")?;
    if !(-90.0..=90.0).contains(&lat) || !(-180.0..=180.0).contains(&lon) {
        return Err("Invalid radar location".into());
    }
    let client = Client::builder()
        .timeout(Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "Could not initialize mPING client")?;
    let endpoint = Url::parse(REPORTS_URL).map_err(|_| "Invalid mPING endpoint")?;
    let since = (Utc::now() - TimeDelta::hours(1)).to_rfc3339();
    let mut url = endpoint.clone();
    url.query_pairs_mut()
        .append_pair("dist", "460000")
        .append_pair("point", &format!("{lon},{lat}"))
        .append_pair("obtime_gte", &since);

    let mut reports = Vec::new();
    let mut visited = HashSet::new();
    loop {
        if !visited.insert(url.clone()) {
            return Err("mPING returned a repeated page".into());
        }
        let response = client
            .get(url)
            .header("Authorization", format!("Token {key}"))
            .header("Accept", "application/json")
            .send()
            .await
            .map_err(|_| "mPING request failed")?;
        if !response.status().is_success() {
            return Err(format!("mPING returned HTTP {}", response.status().as_u16()));
        }
        let page: ReportsPage = response.json().await.map_err(|_| "Invalid mPING response")?;
        reports.extend(page.results);
        let Some(next) = page.next else {
            return Ok(reports);
        };
        url = endpoint.join(&next).map_err(|_| "Invalid mPING page URL")?;
        if url.origin() != endpoint.origin() || url.path() != endpoint.path() {
            return Err("Unexpected mPING page URL".into());
        }
    }
}
