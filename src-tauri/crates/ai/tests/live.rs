//! Reaches a real service with a wrong key: checks the address, the certificate and the error code.

use thesis_studio_ai::{AiError, Assistant, Connection, Provider};

#[test]
#[ignore = "needs the internet"]
fn gemini_rejects_a_wrong_key() {
    let ai = Assistant::default();
    ai.keys.save(Provider::Gemini, "not-a-real-key").unwrap();
    let to = Connection {
        provider: Provider::Gemini,
        model: String::new(),
        local_port: None,
    };
    let models = ai.models(&to);
    ai.keys.delete(Provider::Gemini).unwrap();
    assert_eq!(models, Err(AiError::BadKey));
}
