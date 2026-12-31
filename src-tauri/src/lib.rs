use tauri_plugin_sql::{Migration, MigrationKind};

pub const DB_URL: &str = "sqlite:finance.db";

fn migration_sql(sql: &'static str) -> &'static str {
    if sql.contains("\r\n") {
        sql.replace("\r\n", "\n").leak()
    } else {
        sql
    }
}

fn migrations() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "init",
            sql: migration_sql(include_str!("../migrations/0001_init.sql")),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "core_schema",
            sql: migration_sql(include_str!("../migrations/0002_core_schema.sql")),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "seed_categories",
            sql: migration_sql(include_str!("../migrations/0003_seed_categories.sql")),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "saved_reports",
            sql: migration_sql(include_str!("../migrations/0004_saved_reports.sql")),
            kind: MigrationKind::Up,
        },
    ]
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_sql::Builder::new()
                .add_migrations(DB_URL, migrations())
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
