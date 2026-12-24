pub mod adapters;
pub mod archive;
pub mod comparison;
pub mod db;
pub mod error;
pub mod evidence;
pub mod gates;
pub mod lineage;
pub mod models;
pub mod passport;
pub mod report;
pub mod runner;
pub mod runtime;
pub mod security;
pub mod service;

pub use error::{CoreError, CoreResult};
pub use service::AppService;
