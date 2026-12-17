use crate::library::Snapshot;
use rusqlite::{params, Connection};
use std::path::Path;

pub fn refresh(database: &Path, snapshot: &Snapshot) -> rusqlite::Result<()> {
    let mut connection = Connection::open(database)?;
    let transaction = connection.transaction()?;
    transaction.execute_batch("CREATE VIRTUAL TABLE IF NOT EXISTS notes USING fts5(path UNINDEXED, text, tokenize='trigram');
        CREATE TEMP TABLE seen(path PRIMARY KEY);")?;
    {
        let mut seen = transaction.prepare("INSERT INTO seen VALUES (?)")?;
        let mut insert = transaction.prepare("INSERT INTO notes(path,text) VALUES (?,?)")?;
        let mut current = transaction.prepare("SELECT path,text FROM notes")?;
        let previous = current
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .collect::<rusqlite::Result<std::collections::HashMap<_, _>>>()?;
        for (path, note) in &snapshot.notes {
            seen.execute([path])?;
            if previous.get(path) != Some(&note.text) {
                if previous.contains_key(path) {
                    transaction.execute("DELETE FROM notes WHERE path=?", [path])?;
                }
                insert.execute(params![path, note.text])?;
            }
        }
    }
    transaction.execute(
        "DELETE FROM notes WHERE path NOT IN (SELECT path FROM seen)",
        [],
    )?;
    transaction.commit()
}
pub fn search(database: &Path, query: String) -> rusqlite::Result<Vec<String>> {
    let connection = Connection::open(database)?;
    let mut statement = connection.prepare("SELECT path FROM notes WHERE notes MATCH ?")?;
    let phrase = format!("\"{}\"", query.replace('"', "\"\""));
    let matches = statement.query_map([phrase], |row| row.get(0))?;
    matches.collect()
}
