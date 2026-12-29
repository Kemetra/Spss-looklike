//! Where the person's key is kept: Windows Credential Manager. Other systems, which are only used
//! for development, keep it in memory until the app closes.

use crate::{AiError, Provider};
use std::sync::{Mutex, MutexGuard};

/// One call at a time for the whole program, as a precaution. The authors of the Windows store warn only of one entry used
/// by several threads, and each test has its own. But twice on Windows a test found no key right after it had saved one,
/// and the cause is not known.
static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());

pub struct Keys {
    service: String,
    state: Mutex<store::State>,
}

impl Default for Keys {
    fn default() -> Self {
        Self::named("Thesis Studio AI")
    }
}

impl Keys {
    pub(crate) fn named(service: &str) -> Self {
        Self {
            service: service.into(),
            state: Mutex::default(),
        }
    }

    pub fn save(&self, provider: Provider, key: &str) -> Result<(), AiError> {
        let key = key.trim();
        if key.is_empty() || key.len() > 1000 || !key.chars().all(|c| c.is_ascii_graphic()) {
            return Err(AiError::BadKey);
        }
        store::set(&mut self.state()?.1, &self.service, provider.id(), key)
    }

    pub fn delete(&self, provider: Provider) -> Result<(), AiError> {
        store::delete(&mut self.state()?.1, &self.service, provider.id())
    }

    pub fn exists(&self, provider: Provider) -> Result<bool, AiError> {
        Ok(self.get(provider)?.is_some())
    }

    pub(crate) fn get(&self, provider: Provider) -> Result<Option<String>, AiError> {
        store::get(&mut self.state()?.1, &self.service, provider.id())
    }

    fn state(&self) -> Result<(MutexGuard<'static, ()>, MutexGuard<'_, store::State>), AiError> {
        let turn = ONE_AT_A_TIME.lock().map_err(|_| AiError::KeyStore)?;
        Ok((turn, self.state.lock().map_err(|_| AiError::KeyStore)?))
    }
}

#[cfg(windows)]
mod store {
    use crate::AiError;
    use keyring_core::{CredentialStore, Entry, Error};
    use std::sync::Arc;
    use windows_native_keyring_store::Store;

    #[derive(Default)]
    pub struct State(Option<Arc<CredentialStore>>);

    fn entry(state: &mut State, service: &str, name: &str) -> Result<Entry, AiError> {
        if state.0.is_none() {
            state.0 = Some(Store::new().map_err(|_| AiError::KeyStore)?);
        }
        let store = state.0.as_ref().ok_or(AiError::KeyStore)?;
        Entry::new_in_store(store, service, name).map_err(|_| AiError::KeyStore)
    }

    pub fn set(state: &mut State, service: &str, name: &str, key: &str) -> Result<(), AiError> {
        entry(state, service, name)?
            .set_password(key)
            .map_err(|_| AiError::KeyStore)
    }

    pub fn get(state: &mut State, service: &str, name: &str) -> Result<Option<String>, AiError> {
        match entry(state, service, name)?.get_password() {
            Ok(key) => Ok(Some(key)),
            Err(Error::NoEntry) => Ok(None),
            Err(_) => Err(AiError::KeyStore),
        }
    }

    pub fn delete(state: &mut State, service: &str, name: &str) -> Result<(), AiError> {
        match entry(state, service, name)?.delete_credential() {
            Ok(()) | Err(Error::NoEntry) => Ok(()),
            Err(_) => Err(AiError::KeyStore),
        }
    }
}

#[cfg(not(windows))]
mod store {
    use crate::AiError;
    use std::collections::BTreeMap;

    pub type State = BTreeMap<String, String>;

    pub fn set(state: &mut State, _service: &str, name: &str, key: &str) -> Result<(), AiError> {
        state.insert(name.into(), key.into());
        Ok(())
    }

    pub fn get(state: &mut State, _service: &str, name: &str) -> Result<Option<String>, AiError> {
        Ok(state.get(name).cloned())
    }

    pub fn delete(state: &mut State, _service: &str, name: &str) -> Result<(), AiError> {
        state.remove(name);
        Ok(())
    }
}
