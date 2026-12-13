import { sqlite } from "./index";

let initialized = false;

export function ensureExtendedTables(): void {
  if (initialized) return;

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      email TEXT NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT DEFAULT 'athlete' NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (email);

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY NOT NULL,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE NO ACTION ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);

    CREATE TABLE IF NOT EXISTS user_api_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      user_id INTEGER NOT NULL,
      label TEXT NOT NULL,
      key_hash TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      last_used_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE NO ACTION ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX IF NOT EXISTS user_api_keys_hash_unique ON user_api_keys (key_hash);
    CREATE INDEX IF NOT EXISTS idx_user_api_keys_user_id ON user_api_keys (user_id);

    CREATE TABLE IF NOT EXISTS oauth_connections (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      user_id INTEGER NOT NULL,
      provider TEXT NOT NULL,
      external_athlete_id TEXT NOT NULL,
      athlete_name TEXT,
      access_token TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      scope TEXT,
      last_sync_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE NO ACTION ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX IF NOT EXISTS oauth_connections_user_provider_unique ON oauth_connections (user_id, provider);
    CREATE INDEX IF NOT EXISTS idx_oauth_connections_external_athlete ON oauth_connections (provider, external_athlete_id);

    CREATE TABLE IF NOT EXISTS nutrition_favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      user_id INTEGER DEFAULT 1 NOT NULL,
      label TEXT NOT NULL,
      protein_g REAL DEFAULT 0 NOT NULL,
      carbs_meal_g REAL DEFAULT 0 NOT NULL,
      carbs_effort_g REAL DEFAULT 0 NOT NULL,
      fat_g REAL DEFAULT 0 NOT NULL,
      direct_kcal REAL DEFAULT 0 NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_nutrition_favorites_user_id ON nutrition_favorites (user_id);

    CREATE TABLE IF NOT EXISTS ai_settings (
      id INTEGER PRIMARY KEY NOT NULL,
      provider TEXT DEFAULT 'manual' NOT NULL,
      api_key TEXT,
      base_url TEXT,
      model TEXT,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      title TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      conversation_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      text TEXT NOT NULL,
      provider_used TEXT,
      model_used TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON UPDATE NO ACTION ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS daily_wellness (
      date TEXT PRIMARY KEY NOT NULL,
      resting_hr INTEGER,
      hrv_ms REAL,
      sleep_hours REAL,
      sleep_quality INTEGER,
      energy_score INTEGER,
      soreness_score INTEGER,
      weight_kg REAL,
      notes TEXT,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workout_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      title TEXT NOT NULL,
      sport TEXT NOT NULL,
      description TEXT,
      planned_duration_sec INTEGER,
      planned_distance_m REAL,
      planned_tss REAL,
      structure_json TEXT,
      strength_json TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plan_blocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      plan_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      focus TEXT DEFAULT 'custom' NOT NULL,
      start_date TEXT NOT NULL,
      weeks_count INTEGER DEFAULT 4 NOT NULL,
      color TEXT DEFAULT '#0ea5e9' NOT NULL,
      notes TEXT,
      sort_order INTEGER DEFAULT 0 NOT NULL,
      FOREIGN KEY (plan_id) REFERENCES training_plans(id) ON UPDATE NO ACTION ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS threshold_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      recorded_at TEXT NOT NULL,
      ftp_watts INTEGER NOT NULL,
      lthr_bpm INTEGER NOT NULL,
      max_hr_bpm INTEGER NOT NULL,
      resting_hr_bpm INTEGER NOT NULL,
      threshold_pace_sec_per_km INTEGER NOT NULL,
      swim_css_sec_per_100m INTEGER NOT NULL,
      weight_kg REAL NOT NULL,
      source TEXT DEFAULT 'manual' NOT NULL,
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS nutrition_settings (
      id INTEGER PRIMARY KEY NOT NULL,
      sex TEXT DEFAULT 'homme' NOT NULL,
      birth_date TEXT DEFAULT '1990-01-01' NOT NULL,
      height_cm REAL DEFAULT 175 NOT NULL,
      postural_profile TEXT DEFAULT 'sédentaire' NOT NULL,
      default_daily_steps INTEGER DEFAULT 0 NOT NULL,
      auto_deduct_sport_steps INTEGER DEFAULT 1 NOT NULL,
      default_target_delta_kcal REAL DEFAULT 0 NOT NULL,
      constants_json TEXT,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_nutrition (
      date TEXT PRIMARY KEY NOT NULL,
      steps INTEGER,
      deduct_sport_steps INTEGER,
      postural_profile_override TEXT,
      target_delta_kcal_override REAL,
      tef_mode_override TEXT DEFAULT 'auto' NOT NULL,
      protein_g REAL,
      carbs_meal_g REAL,
      carbs_effort_g REAL,
      fat_g REAL,
      direct_kcal REAL,
      intake_entries_json TEXT,
      extra_activities_json TEXT,
      workout_overrides_json TEXT,
      notes TEXT,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_workouts_date ON workouts (date);
    CREATE INDEX IF NOT EXISTS idx_workout_streams_workout_id ON workout_streams (workout_id);
    CREATE INDEX IF NOT EXISTS idx_plan_blocks_plan_id ON plan_blocks (plan_id);
    CREATE INDEX IF NOT EXISTS idx_plan_workouts_plan_date ON plan_workouts (plan_id, scheduled_date);
    CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation_id ON ai_messages (conversation_id);
  `);

  const workoutCols = sqlite.prepare("PRAGMA table_info(workouts)").all() as Array<{
    name: string;
  }>;
  if (workoutCols.length > 0 && !workoutCols.some((c) => c.name === "analytics_json")) {
    sqlite.exec("ALTER TABLE workouts ADD COLUMN analytics_json TEXT;");
  }
  if (workoutCols.length > 0 && !workoutCols.some((c) => c.name === "user_id")) {
    sqlite.exec("ALTER TABLE workouts ADD COLUMN user_id INTEGER DEFAULT 1 NOT NULL;");
  }
  // Remplacer l'ancien index unique global file_hash par un index composite (user_id, file_hash)
  sqlite.exec("DROP INDEX IF EXISTS workouts_file_hash_unique;");
  sqlite.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS workouts_user_file_hash_unique ON workouts (user_id, file_hash);"
  );
  sqlite.exec(
    "CREATE INDEX IF NOT EXISTS idx_workouts_user_date ON workouts (user_id, date);"
  );

  // Ajouter user_id sur les tables métier mono-utilisateur historiques
  const addUserIdIfMissing = (tableName: string, idxName: string) => {
    const cols = sqlite.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{
      name: string;
    }>;
    if (cols.length > 0 && !cols.some((c) => c.name === "user_id")) {
      sqlite.exec(`ALTER TABLE ${tableName} ADD COLUMN user_id INTEGER DEFAULT 1 NOT NULL;`);
    }
    if (cols.length > 0) {
      sqlite.exec(`CREATE INDEX IF NOT EXISTS ${idxName} ON ${tableName} (user_id);`);
    }
  };

  addUserIdIfMissing("training_plans", "idx_training_plans_user_id");
  addUserIdIfMissing("race_plans", "idx_race_plans_user_id");
  addUserIdIfMissing("workout_templates", "idx_workout_templates_user_id");
  addUserIdIfMissing("threshold_history", "idx_threshold_history_user_id");
  addUserIdIfMissing("ai_conversations", "idx_ai_conversations_user_id");

  // Migration sans perte de daily_wellness vers PK composite (user_id, date)
  const wellnessCols = sqlite.prepare("PRAGMA table_info(daily_wellness)").all() as Array<{
    name: string;
  }>;
  if (wellnessCols.length > 0 && !wellnessCols.some((c) => c.name === "user_id")) {
    sqlite.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE daily_wellness_v2 (
        user_id INTEGER DEFAULT 1 NOT NULL,
        date TEXT NOT NULL,
        resting_hr INTEGER,
        hrv_ms REAL,
        sleep_hours REAL,
        sleep_quality INTEGER,
        energy_score INTEGER,
        soreness_score INTEGER,
        weight_kg REAL,
        notes TEXT,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
        PRIMARY KEY (user_id, date)
      );
      INSERT INTO daily_wellness_v2 (
        user_id, date, resting_hr, hrv_ms, sleep_hours, sleep_quality, energy_score, soreness_score, weight_kg, notes, updated_at
      )
      SELECT 1, date, resting_hr, hrv_ms, sleep_hours, sleep_quality, energy_score, soreness_score, weight_kg, notes, updated_at
      FROM daily_wellness;
      DROP TABLE daily_wellness;
      ALTER TABLE daily_wellness_v2 RENAME TO daily_wellness;
      COMMIT;
    `);
  }

  // Migration sans perte de daily_nutrition vers PK composite (user_id, date)
  const dailyNutriColsPre = sqlite
    .prepare("PRAGMA table_info(daily_nutrition)")
    .all() as Array<{ name: string }>;
  if (dailyNutriColsPre.length > 0 && !dailyNutriColsPre.some((c) => c.name === "direct_kcal")) {
    sqlite.exec("ALTER TABLE daily_nutrition ADD COLUMN direct_kcal REAL;");
  }
  if (
    dailyNutriColsPre.length > 0 &&
    !dailyNutriColsPre.some((c) => c.name === "deduct_sport_steps")
  ) {
    sqlite.exec("ALTER TABLE daily_nutrition ADD COLUMN deduct_sport_steps INTEGER;");
  }
  if (dailyNutriColsPre.length > 0 && !dailyNutriColsPre.some((c) => c.name === "user_id")) {
    sqlite.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE daily_nutrition_v2 (
        user_id INTEGER DEFAULT 1 NOT NULL,
        date TEXT NOT NULL,
        steps INTEGER,
        deduct_sport_steps INTEGER,
        postural_profile_override TEXT,
        target_delta_kcal_override REAL,
        tef_mode_override TEXT DEFAULT 'auto' NOT NULL,
        protein_g REAL,
        carbs_meal_g REAL,
        carbs_effort_g REAL,
        fat_g REAL,
        direct_kcal REAL,
        intake_entries_json TEXT,
        extra_activities_json TEXT,
        workout_overrides_json TEXT,
        notes TEXT,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
        PRIMARY KEY (user_id, date)
      );
      INSERT INTO daily_nutrition_v2 (
        user_id, date, steps, deduct_sport_steps, postural_profile_override, target_delta_kcal_override,
        tef_mode_override, protein_g, carbs_meal_g, carbs_effort_g, fat_g, direct_kcal,
        intake_entries_json, extra_activities_json, workout_overrides_json, notes, updated_at
      )
      SELECT
        1, date, steps, deduct_sport_steps, postural_profile_override, target_delta_kcal_override,
        tef_mode_override, protein_g, carbs_meal_g, carbs_effort_g, fat_g, direct_kcal,
        intake_entries_json, extra_activities_json, workout_overrides_json, notes, updated_at
      FROM daily_nutrition;
      DROP TABLE daily_nutrition;
      ALTER TABLE daily_nutrition_v2 RENAME TO daily_nutrition;
      COMMIT;
    `);
  }

  const racePlanCols = sqlite.prepare("PRAGMA table_info(race_plans)").all() as Array<{
    name: string;
  }>;
  if (racePlanCols.length > 0 && !racePlanCols.some((c) => c.name === "training_plan_id")) {
    sqlite.exec("ALTER TABLE race_plans ADD COLUMN training_plan_id INTEGER;");
  }

  const settingsCols = sqlite.prepare("PRAGMA table_info(user_settings)").all() as Array<{
    name: string;
  }>;
  if (settingsCols.length > 0 && !settingsCols.some((c) => c.name === "zones_json")) {
    sqlite.exec("ALTER TABLE user_settings ADD COLUMN zones_json TEXT;");
  }
  if (settingsCols.length > 0 && !settingsCols.some((c) => c.name === "recent_race_distance_m")) {
    sqlite.exec("ALTER TABLE user_settings ADD COLUMN recent_race_distance_m INTEGER;");
  }
  if (settingsCols.length > 0 && !settingsCols.some((c) => c.name === "recent_race_time_sec")) {
    sqlite.exec("ALTER TABLE user_settings ADD COLUMN recent_race_time_sec INTEGER;");
  }

  const planWorkoutCols = sqlite.prepare("PRAGMA table_info(plan_workouts)").all() as Array<{
    name: string;
  }>;
  if (planWorkoutCols.length > 0 && !planWorkoutCols.some((c) => c.name === "block_id")) {
    sqlite.exec("ALTER TABLE plan_workouts ADD COLUMN block_id INTEGER;");
  }

  const nutriSettingsCols = sqlite
    .prepare("PRAGMA table_info(nutrition_settings)")
    .all() as Array<{ name: string }>;
  if (
    nutriSettingsCols.length > 0 &&
    !nutriSettingsCols.some((c) => c.name === "auto_deduct_sport_steps")
  ) {
    sqlite.exec(
      "ALTER TABLE nutrition_settings ADD COLUMN auto_deduct_sport_steps INTEGER DEFAULT 1 NOT NULL;"
    );
    // Migration douce v4.0 -> v4.1 : ramener l'ancien défaut auto 10 000 pas à 0
    sqlite.exec(
      "UPDATE nutrition_settings SET default_daily_steps = 0 WHERE id = 1 AND default_daily_steps = 10000;"
    );
  }

  const dailyNutriCols = sqlite
    .prepare("PRAGMA table_info(daily_nutrition)")
    .all() as Array<{ name: string }>;
  if (dailyNutriCols.length > 0 && !dailyNutriCols.some((c) => c.name === "direct_kcal")) {
    sqlite.exec("ALTER TABLE daily_nutrition ADD COLUMN direct_kcal REAL;");
  }
  if (
    dailyNutriCols.length > 0 &&
    !dailyNutriCols.some((c) => c.name === "deduct_sport_steps")
  ) {
    sqlite.exec("ALTER TABLE daily_nutrition ADD COLUMN deduct_sport_steps INTEGER;");
  }

  sqlite
    .prepare(
      `INSERT OR IGNORE INTO ai_settings (id, provider, api_key, base_url, model)
       VALUES (1, 'manual', NULL, NULL, NULL)`
    )
    .run();

  sqlite
    .prepare(
      `INSERT OR IGNORE INTO nutrition_settings (
        id, sex, birth_date, height_cm, postural_profile, default_daily_steps, auto_deduct_sport_steps, default_target_delta_kcal
      ) VALUES (1, 'homme', '1990-01-01', 175, 'sédentaire', 0, 1, 0)`
    )
    .run();

  initialized = true;
}
