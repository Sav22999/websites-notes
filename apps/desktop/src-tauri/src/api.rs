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
        Self::at(if cfg!(debug_assertions) { std::env::var("NOTEFOX_API_URL").ok() } else { None })
    }

    fn at(test_url: Option<String>) -> Self {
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
        // A name given here takes the place of the one of the app: the request for the messages does not tell the version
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
    use super::{is_api_path, Api, Request};
    use std::collections::HashMap;
    use std::io::{Read, Write};
    use std::net::TcpListener;

    /// What the server receives for a request with these headers
    fn receive(headers: &[(&str, &str)]) -> String {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", server.local_addr().unwrap());
        let received = std::thread::spawn(move || {
            let (mut client, _) = server.accept().unwrap();
            let mut data = [0; 4096];
            let size = client.read(&mut data).unwrap();
            client.write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 2\r\nconnection: close\r\n\r\n{}").unwrap();
            String::from_utf8_lossy(&data[..size]).to_lowercase()
        });
        let headers: HashMap<_, _> = headers.iter().map(|(name, value)| (name.to_string(), value.to_string())).collect();
        let request = Request { path: "messages".into(), method: "POST".into(), headers, body: Some("{}".into()) };
        assert_eq!(tauri::async_runtime::block_on(Api::at(Some(url)).call(request)).unwrap().text, "{}");
        received.join().unwrap()
    }

    #[test]
    fn asks_for_the_messages_without_version_and_system() {
        let version = env!("CARGO_PKG_VERSION");
        assert!(receive(&[]).contains(&format!("user-agent: notefox/{version} desktop\r\n")));
        let request = receive(&[("User-Agent", "Notefox"), ("Accept-Language", "*"), ("Content-Type", "application/json")]);
        assert_eq!(request.matches("user-agent").count(), 1);
        assert!(request.contains("user-agent: notefox\r\n") && request.contains("accept-language: *\r\n"));
        assert!(!request.contains(version) && !request.contains("desktop") && !request.contains("mac"), "{request}");
    }

    #[test]
    fn accepts_only_the_paths_of_the_api() {
        assert!(is_api_path("login"));
        assert!(is_api_path("data/get/last-update"));
        for path in ["", "/login", "login/", "../admin", "data//get", "login?x=1", "https://example.com", "data/get#x", "login%2f"] {
            assert!(!is_api_path(path), "{path}");
        }
    }
}
