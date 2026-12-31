//! The API sends no CORS headers, so the web view cannot call it: the requests start from here.
//! Only the Notefox API can be reached, whatever the web view asks.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::Duration;

const API_URL: &str = "https://www.notefox.eu/api/v2";

#[derive(Deserialize)]
pub struct Request {
    path: String,
    method: String,
    headers: HashMap<String, String>,
    body: Option<String>,
}

#[derive(Serialize)]
pub struct Response {
    status: u16,
    text: String,
}

pub struct Api {
    client: reqwest::Client,
    url: String,
}

impl Api {
    pub fn new() -> Self {
        // Another address only in the development builds, for the tests with a local server
        let test_url = if cfg!(debug_assertions) { std::env::var("NOTEFOX_API_URL").ok() } else { None };
        let client = reqwest::Client::builder()
            .user_agent(concat!("Notefox/", env!("CARGO_PKG_VERSION"), " desktop"))
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(60))
            .redirect(reqwest::redirect::Policy::none())
            .https_only(test_url.is_none())
            .build()
            .expect("HTTP client");
        Self { client, url: test_url.unwrap_or_else(|| API_URL.into()) }
    }

    pub async fn call(&self, request: Request) -> Result<Response, String> {
        if !is_api_path(&request.path) {
            return Err("path not allowed".into());
        }
        let url = format!("{}/{}/", self.url, request.path);
        let mut call = if request.method == "GET" { self.client.get(url) } else { self.client.post(url) };
        for (name, value) in &request.headers {
            call = call.header(name, value);
        }
        if let Some(body) = request.body {
            call = call.body(body);
        }
        // The error may contain the address, never the body: nothing private can end in a log
        let response = call.send().await.map_err(|error| error.to_string())?;
        let status = response.status().as_u16();
        Ok(Response { status, text: response.text().await.map_err(|error| error.to_string())? })
    }
}

fn is_api_path(path: &str) -> bool {
    !path.is_empty()
        && path.split('/').all(|part| !part.is_empty() && part.chars().all(|letter| letter.is_ascii_lowercase() || letter.is_ascii_digit() || letter == '-'))
}

#[cfg(test)]
mod tests {
    use super::is_api_path;

    #[test]
    fn accepts_only_the_paths_of_the_api() {
        assert!(is_api_path("login"));
        assert!(is_api_path("data/get/last-update"));
        for path in ["", "/login", "login/", "../admin", "data//get", "login?x=1", "https://example.com", "data/get#x", "login%2f"] {
            assert!(!is_api_path(path), "{path}");
        }
    }
}
