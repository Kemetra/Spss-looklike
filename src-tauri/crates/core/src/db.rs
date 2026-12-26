use crate::error::{CoreError, CoreResult};
use crate::models::*;
use rusqlite::{params, Connection, ErrorCode, OptionalExtension};
use std::path::{Path, PathBuf};

pub struct SqliteStore {
    conn: Connection,
    /// Where the damaged store is that this one took the place of.
    pub damaged: Option<PathBuf>,
}

impl SqliteStore {
    /// Open or create the metadata-only SQLite store. Must live in app data dir, never inside study data.
    /// A store that a power cut damaged would keep the app shut for ever, so it is set aside, never deleted.
    pub fn open(db_path: &Path) -> CoreResult<Self> {
        match Self::open_as_it_is(db_path) {
            Err(CoreError::Database(e))
                if matches!(
                    e.sqlite_error_code(),
                    Some(ErrorCode::NotADatabase | ErrorCode::DatabaseCorrupt)
                ) =>
            {
                let damaged = Some(set_aside(db_path)?);
                let store = Self::open_as_it_is(db_path)?;
                Ok(Self { damaged, ..store })
            }
            opened => opened,
        }
    }

    fn open_as_it_is(db_path: &Path) -> CoreResult<Self> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(db_path)?;
        conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")?;
        let store = Self {
            conn,
            damaged: None,
        };
        store.migrate()?;
        Ok(store)
    }

    pub fn open_in_memory() -> CoreResult<Self> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch("PRAGMA foreign_keys = ON;")?;
        let store = Self {
            conn,
            damaged: None,
        };
        store.migrate()?;
        Ok(store)
    }

    fn migrate(&self) -> CoreResult<()> {
        self.conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                applied_at TEXT NOT NULL
            );",
        )?;
        let current: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
                [],
                |row| row.get(0),
            )
            .unwrap_or(0);

        if current < 1 {
            let now = chrono::Utc::now().to_rfc3339();
            self.conn.execute_batch(
                "BEGIN;
                CREATE TABLE workspaces (
                    id TEXT PRIMARY KEY,
                    root_path TEXT UNIQUE NOT NULL,
                    payload_json TEXT NOT NULL
                );
                CREATE TABLE runs (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    started_at TEXT NOT NULL,
                    process_status TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
                );
                CREATE TABLE artifacts (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    relative_path TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    UNIQUE(workspace_id, relative_path),
                    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
                );
                CREATE TABLE approvals (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
                );
                CREATE TABLE plan_revisions (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
                );
                CREATE TABLE hypotheses (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
                );
                CREATE TABLE constructs (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
                );
                CREATE TABLE evidence_links (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    source_type TEXT NOT NULL,
                    source_id TEXT NOT NULL,
                    target_type TEXT NOT NULL,
                    target_id TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
                );
                CREATE TABLE passports (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    run_id TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
                );
                CREATE TABLE comparisons (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
                );
                CREATE TABLE annotations (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
                );
                INSERT INTO schema_migrations (version, applied_at) VALUES (1, datetime('now'));
                COMMIT;",
            )?;
            let _ = now;
        }
        if current < 2 {
            self.conn.execute_batch(
                "BEGIN;
                CREATE TABLE saved_state (
                    name TEXT PRIMARY KEY,
                    payload_json TEXT NOT NULL
                );
                INSERT INTO schema_migrations (version, applied_at) VALUES (2, datetime('now'));
                COMMIT;",
            )?;
        }
        Ok(())
    }

    /// What the person was working on, so that it survives a sudden shutdown. `None` forgets it.
    pub fn save_state(&self, name: &str, payload: Option<&serde_json::Value>) -> CoreResult<()> {
        match payload {
            Some(value) => self.conn.execute(
                "INSERT INTO saved_state (name, payload_json) VALUES (?1, ?2)
                 ON CONFLICT(name) DO UPDATE SET payload_json = excluded.payload_json",
                params![name, value.to_string()],
            )?,
            None => self
                .conn
                .execute("DELETE FROM saved_state WHERE name = ?1", params![name])?,
        };
        Ok(())
    }

    pub fn load_state(&self, name: &str) -> CoreResult<Option<serde_json::Value>> {
        let text: Option<String> = self
            .conn
            .query_row(
                "SELECT payload_json FROM saved_state WHERE name = ?1",
                params![name],
                |row| row.get(0),
            )
            .optional()?;
        // Something unreadable is the same as nothing saved: it must never stop the app.
        Ok(text.and_then(|t| serde_json::from_str(&t).ok()))
    }

    pub fn schema_version(&self) -> CoreResult<i64> {
        let v = self.conn.query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get(0),
        )?;
        Ok(v)
    }

    pub fn upsert_workspace(&self, ws: &Workspace) -> CoreResult<()> {
        let json = serde_json::to_string(ws)?;
        self.conn.execute(
            "INSERT INTO workspaces (id, root_path, payload_json) VALUES (?1, ?2, ?3)
             ON CONFLICT(id) DO UPDATE SET root_path = excluded.root_path, payload_json = excluded.payload_json",
            params![ws.id, ws.root_path, json],
        )?;
        Ok(())
    }

    pub fn list_workspaces(&self) -> CoreResult<Vec<Workspace>> {
        let mut stmt = self
            .conn
            .prepare("SELECT payload_json FROM workspaces ORDER BY rowid ASC")?;
        let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(serde_json::from_str(&row?)?);
        }
        Ok(out)
    }

    pub fn get_workspace(&self, id: &str) -> CoreResult<Option<Workspace>> {
        let raw: Option<String> = self
            .conn
            .query_row(
                "SELECT payload_json FROM workspaces WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .optional()?;
        raw.map(|s| serde_json::from_str(&s).map_err(Into::into))
            .transpose()
    }

    pub fn find_workspace_by_root(&self, root_path: &str) -> CoreResult<Option<Workspace>> {
        let raw: Option<String> = self
            .conn
            .query_row(
                "SELECT payload_json FROM workspaces WHERE root_path = ?1",
                params![root_path],
                |r| r.get(0),
            )
            .optional()?;
        raw.map(|s| serde_json::from_str(&s).map_err(Into::into))
            .transpose()
    }

    pub fn upsert_run(&self, run: &RunRecord) -> CoreResult<()> {
        let json = serde_json::to_string(run)?;
        let status = serde_json::to_string(&run.process_status)?;
        self.conn.execute(
            "INSERT INTO runs (id, workspace_id, started_at, process_status, payload_json)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET process_status = excluded.process_status, payload_json = excluded.payload_json",
            params![run.id, run.workspace_id, run.started_at, status, json],
        )?;
        Ok(())
    }

    pub fn list_runs(&self, workspace_id: &str) -> CoreResult<Vec<RunRecord>> {
        let mut stmt = self.conn.prepare(
            "SELECT payload_json FROM runs WHERE workspace_id = ?1 ORDER BY started_at ASC",
        )?;
        let rows = stmt.query_map(params![workspace_id], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(serde_json::from_str(&row?)?);
        }
        Ok(out)
    }

    pub fn list_all_runs(&self) -> CoreResult<Vec<RunRecord>> {
        let mut stmt = self
            .conn
            .prepare("SELECT payload_json FROM runs ORDER BY started_at ASC")?;
        let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(serde_json::from_str(&row?)?);
        }
        Ok(out)
    }

    pub fn get_run(&self, run_id: &str) -> CoreResult<Option<RunRecord>> {
        let raw: Option<String> = self
            .conn
            .query_row(
                "SELECT payload_json FROM runs WHERE id = ?1",
                params![run_id],
                |r| r.get(0),
            )
            .optional()?;
        raw.map(|s| serde_json::from_str(&s).map_err(Into::into))
            .transpose()
    }

    pub fn upsert_artifact(&self, art: &Artifact) -> CoreResult<()> {
        let json = serde_json::to_string(art)?;
        self.conn.execute(
            "INSERT INTO artifacts (id, workspace_id, relative_path, payload_json)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(workspace_id, relative_path) DO UPDATE SET payload_json = excluded.payload_json",
            params![art.id, art.workspace_id, art.relative_path, json],
        )?;
        Ok(())
    }

    pub fn list_artifacts(&self, workspace_id: &str) -> CoreResult<Vec<Artifact>> {
        let mut stmt = self.conn.prepare(
            "SELECT payload_json FROM artifacts WHERE workspace_id = ?1 ORDER BY relative_path ASC",
        )?;
        let rows = stmt.query_map(params![workspace_id], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(serde_json::from_str(&row?)?);
        }
        Ok(out)
    }

    pub fn get_artifact(&self, artifact_id: &str) -> CoreResult<Option<Artifact>> {
        let raw: Option<String> = self
            .conn
            .query_row(
                "SELECT payload_json FROM artifacts WHERE id = ?1",
                params![artifact_id],
                |r| r.get(0),
            )
            .optional()?;
        raw.map(|s| serde_json::from_str(&s).map_err(Into::into))
            .transpose()
    }

    pub fn upsert_approval(&self, a: &ApprovalEvidence) -> CoreResult<()> {
        let json = serde_json::to_string(a)?;
        self.conn.execute(
            "INSERT INTO approvals (id, workspace_id, payload_json) VALUES (?1, ?2, ?3)
             ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json",
            params![a.id, a.workspace_id, json],
        )?;
        Ok(())
    }

    pub fn list_approvals(&self, workspace_id: &str) -> CoreResult<Vec<ApprovalEvidence>> {
        let mut stmt = self
            .conn
            .prepare("SELECT payload_json FROM approvals WHERE workspace_id = ?1")?;
        let rows = stmt.query_map(params![workspace_id], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(serde_json::from_str(&row?)?);
        }
        Ok(out)
    }

    pub fn insert_plan_revision_append_only(&self, rev: &ResearchPlanRevision) -> CoreResult<()> {
        let json = serde_json::to_string(rev)?;
        self.conn.execute(
            "INSERT INTO plan_revisions (id, workspace_id, created_at, payload_json)
             VALUES (?1, ?2, ?3, ?4)",
            params![rev.id, rev.workspace_id, rev.created_at, json],
        )?;
        Ok(())
    }

    pub fn upsert_plan_revision_seed(&self, rev: &ResearchPlanRevision) -> CoreResult<()> {
        let json = serde_json::to_string(rev)?;
        self.conn.execute(
            "INSERT INTO plan_revisions (id, workspace_id, created_at, payload_json)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(id) DO NOTHING",
            params![rev.id, rev.workspace_id, rev.created_at, json],
        )?;
        Ok(())
    }

    pub fn list_plan_revisions(&self, workspace_id: &str) -> CoreResult<Vec<ResearchPlanRevision>> {
        let mut stmt = self.conn.prepare(
            "SELECT payload_json FROM plan_revisions WHERE workspace_id = ?1 ORDER BY created_at ASC",
        )?;
        let rows = stmt.query_map(params![workspace_id], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(serde_json::from_str(&row?)?);
        }
        Ok(out)
    }

    pub fn upsert_hypothesis_seed(&self, h: &ResearchHypothesis) -> CoreResult<()> {
        let json = serde_json::to_string(h)?;
        self.conn.execute(
            "INSERT INTO hypotheses (id, workspace_id, payload_json) VALUES (?1, ?2, ?3)
             ON CONFLICT(id) DO NOTHING",
            params![h.id, h.workspace_id, json],
        )?;
        Ok(())
    }

    pub fn list_hypotheses(&self, workspace_id: &str) -> CoreResult<Vec<ResearchHypothesis>> {
        let mut stmt = self.conn.prepare(
            "SELECT payload_json FROM hypotheses WHERE workspace_id = ?1 ORDER BY id ASC",
        )?;
        let rows = stmt.query_map(params![workspace_id], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(serde_json::from_str(&row?)?);
        }
        Ok(out)
    }

    pub fn upsert_construct_seed(&self, c: &ConstructDefinition) -> CoreResult<()> {
        let json = serde_json::to_string(c)?;
        self.conn.execute(
            "INSERT INTO constructs (id, workspace_id, payload_json) VALUES (?1, ?2, ?3)
             ON CONFLICT(id) DO NOTHING",
            params![c.id, c.workspace_id, json],
        )?;
        Ok(())
    }

    pub fn list_constructs(&self, workspace_id: &str) -> CoreResult<Vec<ConstructDefinition>> {
        let mut stmt = self.conn.prepare(
            "SELECT payload_json FROM constructs WHERE workspace_id = ?1 ORDER BY id ASC",
        )?;
        let rows = stmt.query_map(params![workspace_id], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(serde_json::from_str(&row?)?);
        }
        Ok(out)
    }

    pub fn upsert_evidence_link(&self, link: &EvidenceLink) -> CoreResult<()> {
        let json = serde_json::to_string(link)?;
        self.conn.execute(
            "INSERT INTO evidence_links (id, workspace_id, source_type, source_id, target_type, target_id, payload_json)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(id) DO NOTHING",
            params![
                link.id,
                link.workspace_id,
                link.source_type,
                link.source_id,
                link.target_type,
                link.target_id,
                json
            ],
        )?;
        Ok(())
    }

    pub fn list_evidence_links(&self, workspace_id: &str) -> CoreResult<Vec<EvidenceLink>> {
        let mut stmt = self.conn.prepare(
            "SELECT payload_json FROM evidence_links WHERE workspace_id = ?1 ORDER BY id ASC",
        )?;
        let rows = stmt.query_map(params![workspace_id], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(serde_json::from_str(&row?)?);
        }
        Ok(out)
    }

    pub fn upsert_passport(&self, p: &ReproducibilityPassport) -> CoreResult<()> {
        let json = serde_json::to_string(p)?;
        self.conn.execute(
            "INSERT INTO passports (id, workspace_id, run_id, payload_json) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json",
            params![p.id, p.workspace_id, p.run_id, json],
        )?;
        Ok(())
    }

    pub fn list_passports(&self, workspace_id: &str) -> CoreResult<Vec<ReproducibilityPassport>> {
        let mut stmt = self.conn.prepare(
            "SELECT payload_json FROM passports WHERE workspace_id = ?1 ORDER BY id ASC",
        )?;
        let rows = stmt.query_map(params![workspace_id], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(serde_json::from_str(&row?)?);
        }
        Ok(out)
    }

    pub fn insert_comparison(&self, cmp: &ComparisonResult) -> CoreResult<()> {
        let json = serde_json::to_string(cmp)?;
        self.conn.execute(
            "INSERT INTO comparisons (id, workspace_id, created_at, payload_json)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json",
            params![cmp.id, cmp.workspace_id, cmp.created_at, json],
        )?;
        Ok(())
    }

    pub fn list_comparisons(&self, workspace_id: &str) -> CoreResult<Vec<ComparisonResult>> {
        let mut stmt = self.conn.prepare(
            "SELECT payload_json FROM comparisons WHERE workspace_id = ?1 ORDER BY created_at DESC",
        )?;
        let rows = stmt.query_map(params![workspace_id], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(serde_json::from_str(&row?)?);
        }
        Ok(out)
    }

    pub fn insert_annotation(&self, ann: &HumanAnnotation) -> CoreResult<()> {
        let json = serde_json::to_string(ann)?;
        self.conn.execute(
            "INSERT INTO annotations (id, workspace_id, created_at, payload_json)
             VALUES (?1, ?2, ?3, ?4)",
            params![ann.id, ann.workspace_id, ann.created_at, json],
        )?;
        Ok(())
    }

    pub fn list_annotations(&self, workspace_id: &str) -> CoreResult<Vec<HumanAnnotation>> {
        let mut stmt = self.conn.prepare(
            "SELECT payload_json FROM annotations WHERE workspace_id = ?1 ORDER BY created_at DESC",
        )?;
        let rows = stmt.query_map(params![workspace_id], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(serde_json::from_str(&row?)?);
        }
        Ok(out)
    }

    pub fn table_names(&self) -> CoreResult<Vec<String>> {
        let mut stmt = self
            .conn
            .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")?;
        let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }
}

/// Gives a store that cannot be opened another name, with the two files that SQLite keeps beside it.
fn set_aside(db_path: &Path) -> CoreResult<PathBuf> {
    let when = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let beside = |path: &Path, ending: &str| {
        let mut name = path.as_os_str().to_owned();
        name.push(ending);
        PathBuf::from(name)
    };
    let aside = beside(db_path, &format!(".damaged-{when}"));
    std::fs::rename(db_path, &aside)?;
    for ending in ["-wal", "-shm"] {
        let extra = beside(db_path, ending);
        if extra.exists() {
            std::fs::rename(extra, beside(&aside, ending))?;
        }
    }
    Ok(aside)
}
