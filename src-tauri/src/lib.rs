use tauri_plugin_sql::{Migration, MigrationKind};

pub const DB_URL: &str = "sqlite:finance.db";

fn migrations() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "init",
            sql: include_str!("../migrations/0001_init.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "core_schema",
            sql: include_str!("../migrations/0002_core_schema.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "seed_categories",
            sql: include_str!("../migrations/0003_seed_categories.sql"),
            kind: MigrationKind::Up,
        },
    ]
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::new()
                .add_migrations(DB_URL, migrations())
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
