//! The notes on this computer: one SQLite file, so that the changes of one call are all written or none of them.

use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

pub struct Storage(Mutex<Connection>);

impl Storage {
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        Self::prepare(Connection::open(path)?)
    }

    fn prepare(connection: Connection) -> rusqlite::Result<Self> {
        connection.pragma_update(None, "journal_mode", "WAL")?;
        // A power cut must not lose what the interface has already shown as saved
        connection.pragma_update(None, "synchronous", "FULL")?;
        connection.execute("CREATE TABLE IF NOT EXISTS entries (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID", [])?;
        Ok(Self(Mutex::new(connection)))
    }

    pub fn read(&self, keys: &[String]) -> rusqlite::Result<HashMap<String, String>> {
        let connection = self.0.lock().unwrap_or_else(|error| error.into_inner());
        let mut statement = connection.prepare_cached("SELECT value FROM entries WHERE key = ?1")?;
        let mut found = HashMap::new();
        for key in keys {
            if let Some(value) = statement.query_row(params![key], |row| row.get(0)).optional()? {
                found.insert(key.clone(), value);
            }
        }
        Ok(found)
    }

    pub fn write(&self, changes: &HashMap<String, Option<String>>) -> rusqlite::Result<()> {
        let mut connection = self.0.lock().unwrap_or_else(|error| error.into_inner());
        let transaction = connection.transaction()?;
        for (key, value) in changes {
            match value {
                Some(value) => transaction.execute(
                    "INSERT INTO entries (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
                    params![key, value],
                )?,
                None => transaction.execute("DELETE FROM entries WHERE key = ?1", params![key])?,
            };
        }
        transaction.commit()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn changes(items: &[(&str, Option<&str>)]) -> HashMap<String, Option<String>> {
        items.iter().map(|(key, value)| (key.to_string(), value.map(str::to_string))).collect()
    }

    #[test]
    fn writes_replaces_and_removes() {
        let storage = Storage::prepare(Connection::open_in_memory().unwrap()).unwrap();
        storage.write(&changes(&[("a", Some("1")), ("b", Some("2"))])).unwrap();
        storage.write(&changes(&[("a", Some("perché 🦊")), ("b", None)])).unwrap();
        let found = storage.read(&["a".into(), "b".into(), "c".into()]).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found["a"], "perché 🦊");
    }

    #[test]
    fn keeps_the_notes_after_closing() {
        let folder = std::env::temp_dir().join(format!("notefox-test-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let path = folder.join("notes.db");
        Storage::open(&path).unwrap().write(&changes(&[("note", Some("testo"))])).unwrap();
        assert_eq!(Storage::open(&path).unwrap().read(&["note".into()]).unwrap()["note"], "testo");
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
