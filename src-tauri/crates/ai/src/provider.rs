//! Talks to the chosen service. The key is read here, put in one header, and goes nowhere else.

use crate::{AiError, Keys, Preview, Reply, Task};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;
use ureq::http::Response;
use ureq::{Agent, Body};

const REPLY_LIMIT_BYTES: u64 = 4 * 1024 * 1024;

/// A model on an ordinary computer can take minutes to load, and an online one to think about a
/// whole study plan. The person can stop waiting at any time.
const REPLY_WAIT: Duration = Duration::from_secs(300);

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Gemini,
    Openai,
    Claude,
    /// A model running on this computer, through Ollama or a program with the same address format.
    Local,
}

impl Provider {
    pub(crate) fn id(self) -> &'static str {
        match self {
            Self::Gemini => "gemini",
            Self::Openai => "openai",
            Self::Claude => "claude",
            Self::Local => "local",
        }
    }

    /// Names seen in each service's documentation on 2026-12-24. The person can pick another one
    /// from the list that the service returns.
    pub fn default_model(self) -> &'static str {
        match self {
            Self::Gemini => "gemini-3.8-flash",
            Self::Openai => "gpt-6.3-astra",
            Self::Claude => "claude-opus-5-6",
            Self::Local => "",
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Connection {
    pub provider: Provider,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub local_port: Option<u16>,
}

#[derive(Default)]
pub struct Assistant {
    pub keys: Keys,
    test_address: Option<String>,
}

impl Assistant {
    /// Sends every service's traffic to a test server.
    #[doc(hidden)]
    pub fn for_tests(address: String) -> Self {
        Self {
            // Windows has one store for the whole computer, so tests must not share a name.
            keys: Keys::named(&format!("Thesis Studio AI test {address}")),
            test_address: Some(address),
        }
    }

    /// The models this key can use. Asking for them is free, so it is also how a key is tested.
    pub fn models(&self, to: &Connection) -> Result<Vec<String>, AiError> {
        // Claude sends twenty names at a time unless asked for more.
        let path = if to.provider == Provider::Claude {
            "models?limit=1000"
        } else {
            "models"
        };
        let mut request = agent(to.provider, Duration::from_secs(20)).get(self.url(to, path));
        for (name, value) in self.headers(to)? {
            request = request.header(name, value);
        }
        let reply = read(request.call())?;
        let models: Vec<String> = reply["data"]
            .as_array()
            .ok_or(AiError::Unreadable)?
            .iter()
            .filter_map(|m| m["id"].as_str())
            .map(|id| id.trim_start_matches("models/").to_string())
            .collect();
        Ok(models)
    }

    pub fn ask(&self, to: &Connection, task: &Task) -> Result<Reply, AiError> {
        let preview = task.preview()?;
        let model = match to.model.trim() {
            "" => to.provider.default_model(),
            model => model,
        };
        if model.is_empty() {
            return Err(AiError::ModelMissing);
        }
        let claude = to.provider == Provider::Claude;
        let (path, body) = if claude {
            ("messages", claude_body(model, &preview, task.schema(false)))
        } else {
            (
                "chat/completions",
                chat_body(model, &preview, task.schema(to.provider == Provider::Local)),
            )
        };
        let mut request = agent(to.provider, REPLY_WAIT)
            .post(self.url(to, path))
            .header("content-type", "application/json");
        for (name, value) in self.headers(to)? {
            request = request.header(name, value);
        }
        let reply = read(request.send(body.to_string()))?;
        let text = if claude {
            claude_text(&reply)?
        } else {
            chat_text(&reply)?
        };
        task.read_reply(&text)
    }

    fn url(&self, to: &Connection, path: &str) -> String {
        let base = match (&self.test_address, to.provider) {
            (Some(address), _) => address.clone(),
            (None, Provider::Gemini) => {
                "https://generativelanguage.googleapis.com/v1beta/openai".into()
            }
            (None, Provider::Openai) => "https://api.openai.com/v1".into(),
            (None, Provider::Claude) => "https://api.anthropic.com/v1".into(),
            (None, Provider::Local) => {
                format!("http://127.0.0.1:{}/v1", to.local_port.unwrap_or(11434))
            }
        };
        format!("{base}/{path}")
    }

    fn headers(&self, to: &Connection) -> Result<Vec<(&'static str, String)>, AiError> {
        if to.provider == Provider::Local {
            return Ok(vec![]);
        }
        let key = self.keys.get(to.provider)?.ok_or(AiError::NoKey)?;
        Ok(match to.provider {
            Provider::Claude => vec![
                ("x-api-key", key),
                ("anthropic-version", "2026-10-21".into()),
            ],
            _ => vec![("authorization", format!("Bearer {key}"))],
        })
    }
}

impl Drop for Assistant {
    fn drop(&mut self) {
        if self.test_address.is_some() {
            for provider in [Provider::Gemini, Provider::Openai, Provider::Claude] {
                let _ = self.keys.delete(provider);
            }
        }
    }
}

fn agent(provider: Provider, wait: Duration) -> Agent {
    let settings = Agent::config_builder();
    // What is meant for this computer must not go to the proxy of a university.
    let settings = match provider {
        Provider::Local => settings.proxy(None),
        _ => settings,
    };
    settings
        .timeout_global(Some(wait))
        .timeout_connect(Some(Duration::from_secs(15)))
        // A redirect could carry the key to another address.
        .max_redirects(0)
        .http_status_as_error(false)
        .tls_config(
            ureq::tls::TlsConfig::builder()
                .provider(ureq::tls::TlsProvider::NativeTls)
                .root_certs(ureq::tls::RootCerts::PlatformVerifier)
                .build(),
        )
        .build()
        .into()
}

fn read(reply: Result<Response<Body>, ureq::Error>) -> Result<Value, AiError> {
    let failed = |e: ureq::Error| match e {
        ureq::Error::Timeout(_) => AiError::Timeout,
        ureq::Error::BodyExceedsLimit(_) => AiError::Unreadable,
        _ => AiError::Offline,
    };
    let mut reply = reply.map_err(failed)?;
    let status = reply.status().as_u16();
    let body = reply
        .body_mut()
        .with_config()
        .limit(REPLY_LIMIT_BYTES)
        .read_to_string()
        .map_err(failed)?;
    match status {
        200..=299 => serde_json::from_str(&body).map_err(|_| AiError::Unreadable),
        _ => Err(status_error(status, &body.to_lowercase())),
    }
}

fn status_error(status: u16, body: &str) -> AiError {
    match status {
        401 | 403 => AiError::BadKey,
        // Gemini reports a wrong key, and Claude an empty balance, as a bad request.
        400 if body.contains("api key") || body.contains("api_key") => AiError::BadKey,
        400 if body.contains("credit balance") || body.contains("usage limits") => AiError::Quota,
        // Claude prepares the form of the reply first, and can be too busy for that alone.
        429 if body.contains("schema_compilation") => AiError::Busy,
        402 | 429 => AiError::Quota,
        404 => AiError::ModelMissing,
        500 | 502 | 503 | 504 | 529 => AiError::Busy,
        _ => AiError::Service(status),
    }
}

fn chat_body(model: &str, preview: &Preview, schema: Option<Value>) -> Value {
    let mut body = json!({
        "model": model,
        "messages": [
            {"role": "system", "content": preview.instructions},
            {"role": "user", "content": preview.content},
        ],
    });
    if let Some(schema) = schema {
        body["response_format"] = json!({
            "type": "json_schema",
            "json_schema": {"name": "reply", "strict": true, "schema": schema},
        });
    }
    body
}

fn chat_text(reply: &Value) -> Result<String, AiError> {
    let choice = &reply["choices"][0];
    // Gemini leaves the message out when it declines.
    let declined = choice.is_object() && choice["message"].is_null();
    if declined
        || choice["message"]["refusal"].is_string()
        || choice["finish_reason"] == "content_filter"
    {
        return Err(AiError::Refused);
    }
    if choice["finish_reason"] == "length" {
        return Err(AiError::CutShort);
    }
    choice["message"]["content"]
        .as_str()
        .map(str::to_string)
        .ok_or(AiError::Unreadable)
}

fn claude_body(model: &str, preview: &Preview, schema: Option<Value>) -> Value {
    let mut body = json!({
        "model": model,
        // What the model thinks counts too, and a map of a long plan fills many lines.
        "max_tokens": 20000,
        "system": preview.instructions,
        "messages": [{"role": "user", "content": preview.content}],
    });
    if let Some(schema) = schema {
        body["output_config"] = json!({"format": {"type": "json_schema", "schema": schema}});
    }
    body
}

fn claude_text(reply: &Value) -> Result<String, AiError> {
    match reply["stop_reason"].as_str() {
        Some("end_turn" | "stop_sequence") => {}
        Some("refusal") => return Err(AiError::Refused),
        Some("max_tokens") => return Err(AiError::CutShort),
        _ => return Err(AiError::Unreadable),
    }
    reply["content"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|block| block["type"] == "text")
        .filter_map(|block| block["text"].as_str())
        .next_back()
        .map(str::to_string)
        .ok_or(AiError::Unreadable)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_model_on_this_computer_is_asked_without_a_proxy() {
        assert!(agent(Provider::Local, REPLY_WAIT)
            .config()
            .proxy()
            .is_none());
    }
}
