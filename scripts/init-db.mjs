import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const dataDir = path.resolve(process.cwd(), "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, "training.db");
const db = new Database(dbPath, { fileMustExist: false });

db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");
db.pragma("foreign_keys = ON");
db.pragma("synchronous = NORMAL");

db.exec(`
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

  CREATE TABLE IF NOT EXISTS exercises (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    name TEXT NOT NULL,
    discipline TEXT NOT NULL,
    muscle_group TEXT NOT NULL,
    default_sets INTEGER DEFAULT 3 NOT NULL,
    default_reps TEXT DEFAULT '10' NOT NULL,
    notes TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS exercises_name_unique ON exercises (name);

  CREATE TABLE IF NOT EXISTS user_settings (
    id INTEGER PRIMARY KEY NOT NULL,
    ftp_watts INTEGER DEFAULT 260 NOT NULL,
    lthr_bpm INTEGER DEFAULT 172 NOT NULL,
    max_hr_bpm INTEGER DEFAULT 192 NOT NULL,
    resting_hr_bpm INTEGER DEFAULT 48 NOT NULL,
    threshold_pace_sec_per_km INTEGER DEFAULT 255 NOT NULL,
    swim_css_sec_per_100m INTEGER DEFAULT 105 NOT NULL,
    weight_kg REAL DEFAULT 70 NOT NULL,
    recent_race_distance_m INTEGER,
    recent_race_time_sec INTEGER,
    zones_json TEXT
  );

  CREATE TABLE IF NOT EXISTS training_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    user_id INTEGER DEFAULT 1 NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    target_race_name TEXT NOT NULL,
    target_race_date TEXT NOT NULL,
    status TEXT DEFAULT 'standby' NOT NULL,
    validated_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workouts (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    user_id INTEGER DEFAULT 1 NOT NULL,
    title TEXT NOT NULL,
    sport TEXT NOT NULL,
    date TEXT NOT NULL,
    status TEXT DEFAULT 'planned' NOT NULL,
    source TEXT DEFAULT 'manual' NOT NULL,
    file_hash TEXT,
    description TEXT,
    planned_duration_sec INTEGER,
    planned_distance_m REAL,
    planned_tss REAL,
    actual_duration_sec INTEGER,
    actual_distance_m REAL,
    elevation_gain_m REAL,
    avg_hr INTEGER,
    max_hr INTEGER,
    avg_power INTEGER,
    normalized_power INTEGER,
    avg_pace_sec_per_km REAL,
    tss REAL,
    intensity_factor REAL,
    rpe INTEGER,
    feeling_notes TEXT,
    structure_json TEXT,
    strength_json TEXT,
    analytics_json TEXT,
    source_plan_id INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_workouts_date ON workouts (date);

  CREATE TABLE IF NOT EXISTS workout_streams (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    workout_id INTEGER NOT NULL,
    points_json TEXT NOT NULL,
    FOREIGN KEY (workout_id) REFERENCES workouts(id) ON UPDATE NO ACTION ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_workout_streams_workout_id ON workout_streams (workout_id);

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
  CREATE INDEX IF NOT EXISTS idx_plan_blocks_plan_id ON plan_blocks (plan_id);

  CREATE TABLE IF NOT EXISTS plan_workouts (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    plan_id INTEGER NOT NULL,
    block_id INTEGER,
    scheduled_date TEXT NOT NULL,
    sport TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    planned_duration_sec INTEGER DEFAULT 0 NOT NULL,
    planned_distance_m REAL DEFAULT 0 NOT NULL,
    estimated_tss REAL DEFAULT 0 NOT NULL,
    structure_json TEXT,
    linked_workout_id INTEGER,
    FOREIGN KEY (plan_id) REFERENCES training_plans(id) ON UPDATE NO ACTION ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_plan_workouts_plan_date ON plan_workouts (plan_id, scheduled_date);

  CREATE TABLE IF NOT EXISTS race_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    user_id INTEGER DEFAULT 1 NOT NULL,
    name TEXT NOT NULL,
    race_date TEXT,
    sport TEXT DEFAULT 'run' NOT NULL,
    target_time_sec INTEGER NOT NULL,
    pacing_strategy TEXT DEFAULT 'even_effort' NOT NULL,
    course_json TEXT NOT NULL,
    nutrition_json TEXT NOT NULL,
    training_plan_id INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
  );

  CREATE TABLE IF NOT EXISTS gear (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    name TEXT NOT NULL,
    category TEXT DEFAULT 'running_shoes' NOT NULL,
    brand TEXT,
    distance_km REAL DEFAULT 0 NOT NULL,
    max_distance_km REAL,
    status TEXT DEFAULT 'active' NOT NULL,
    purchase_date TEXT,
    retired_at TEXT,
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
  );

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
    user_id INTEGER DEFAULT 1 NOT NULL,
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
  CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation_id ON ai_messages (conversation_id);

  CREATE TABLE IF NOT EXISTS daily_wellness (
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

  CREATE TABLE IF NOT EXISTS workout_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    user_id INTEGER DEFAULT 1 NOT NULL,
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

  CREATE TABLE IF NOT EXISTS threshold_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    user_id INTEGER DEFAULT 1 NOT NULL,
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
`);

// Compatibilité ascendante si une ancienne base SQLite est montée sans les nouvelles colonnes
function addColumnIfMissing(table, column, sqlDef) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (cols.length > 0 && !cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${sqlDef};`);
  }
}

addColumnIfMissing("workouts", "user_id", "user_id INTEGER DEFAULT 1 NOT NULL");
addColumnIfMissing("workouts", "source_plan_id", "source_plan_id INTEGER");
addColumnIfMissing("workouts", "analytics_json", "analytics_json TEXT");
addColumnIfMissing("training_plans", "user_id", "user_id INTEGER DEFAULT 1 NOT NULL");
addColumnIfMissing("race_plans", "user_id", "user_id INTEGER DEFAULT 1 NOT NULL");
addColumnIfMissing("race_plans", "training_plan_id", "training_plan_id INTEGER");
addColumnIfMissing("ai_conversations", "user_id", "user_id INTEGER DEFAULT 1 NOT NULL");
addColumnIfMissing("workout_templates", "user_id", "user_id INTEGER DEFAULT 1 NOT NULL");
addColumnIfMissing("threshold_history", "user_id", "user_id INTEGER DEFAULT 1 NOT NULL");

db.exec(`
  DROP INDEX IF EXISTS workouts_file_hash_unique;
  CREATE UNIQUE INDEX IF NOT EXISTS workouts_user_file_hash_unique ON workouts (user_id, file_hash);
  CREATE INDEX IF NOT EXISTS idx_workouts_user_date ON workouts (user_id, date);
  CREATE INDEX IF NOT EXISTS idx_training_plans_user_id ON training_plans (user_id);
  CREATE INDEX IF NOT EXISTS idx_race_plans_user_id ON race_plans (user_id);
  CREATE INDEX IF NOT EXISTS idx_workout_templates_user_id ON workout_templates (user_id);
  CREATE INDEX IF NOT EXISTS idx_threshold_history_user_date ON threshold_history (user_id, recorded_at);
`);

// Migration atomique daily_wellness / daily_nutrition -> PK (user_id, date) si ancienne base mono-utilisateur
const wellnessCols = db.prepare("PRAGMA table_info(daily_wellness)").all();
if (wellnessCols.length > 0 && !wellnessCols.some((c) => c.name === "user_id")) {
  db.exec(`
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
    INSERT OR IGNORE INTO daily_wellness_v2 (
      user_id, date, resting_hr, hrv_ms, sleep_hours, sleep_quality,
      energy_score, soreness_score, weight_kg, notes, updated_at
    )
    SELECT
      1, date, resting_hr, hrv_ms, sleep_hours, sleep_quality,
      energy_score, soreness_score, weight_kg, notes, updated_at
    FROM daily_wellness;
    DROP TABLE daily_wellness;
    ALTER TABLE daily_wellness_v2 RENAME TO daily_wellness;
    COMMIT;
  `);
}

const dailyNutriCheckCols = db.prepare("PRAGMA table_info(daily_nutrition)").all();
if (dailyNutriCheckCols.length > 0 && !dailyNutriCheckCols.some((c) => c.name === "user_id")) {
  addColumnIfMissing("daily_nutrition", "direct_kcal", "direct_kcal REAL");
  addColumnIfMissing("daily_nutrition", "deduct_sport_steps", "deduct_sport_steps INTEGER");
  db.exec(`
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
    INSERT OR IGNORE INTO daily_nutrition_v2 (
      user_id, date, steps, deduct_sport_steps, postural_profile_override,
      target_delta_kcal_override, tef_mode_override, protein_g, carbs_meal_g,
      carbs_effort_g, fat_g, direct_kcal, intake_entries_json, extra_activities_json,
      workout_overrides_json, notes, updated_at
    )
    SELECT
      1, date, steps, deduct_sport_steps, postural_profile_override,
      target_delta_kcal_override, tef_mode_override, protein_g, carbs_meal_g,
      carbs_effort_g, fat_g, direct_kcal, intake_entries_json, extra_activities_json,
      workout_overrides_json, notes, updated_at
    FROM daily_nutrition;
    DROP TABLE daily_nutrition;
    ALTER TABLE daily_nutrition_v2 RENAME TO daily_nutrition;
    COMMIT;
  `);
}

const settingsColumns = db.prepare("PRAGMA table_info(user_settings)").all();
if (settingsColumns.length > 0 && !settingsColumns.some((col) => col.name === "zones_json")) {
  db.exec("ALTER TABLE user_settings ADD COLUMN zones_json TEXT;");
}
if (settingsColumns.length > 0 && !settingsColumns.some((col) => col.name === "recent_race_distance_m")) {
  db.exec("ALTER TABLE user_settings ADD COLUMN recent_race_distance_m INTEGER;");
}
if (settingsColumns.length > 0 && !settingsColumns.some((col) => col.name === "recent_race_time_sec")) {
  db.exec("ALTER TABLE user_settings ADD COLUMN recent_race_time_sec INTEGER;");
}

const planWorkoutColumns = db.prepare("PRAGMA table_info(plan_workouts)").all();
if (planWorkoutColumns.length > 0 && !planWorkoutColumns.some((col) => col.name === "block_id")) {
  db.exec("ALTER TABLE plan_workouts ADD COLUMN block_id INTEGER;");
}

const nutriSettingsCols = db.prepare("PRAGMA table_info(nutrition_settings)").all();
if (
  nutriSettingsCols.length > 0 &&
  !nutriSettingsCols.some((col) => col.name === "auto_deduct_sport_steps")
) {
  db.exec(
    "ALTER TABLE nutrition_settings ADD COLUMN auto_deduct_sport_steps INTEGER DEFAULT 1 NOT NULL;"
  );
  db.exec(
    "UPDATE nutrition_settings SET default_daily_steps = 0 WHERE id = 1 AND default_daily_steps = 10000;"
  );
}

const dailyNutriCols = db.prepare("PRAGMA table_info(daily_nutrition)").all();
if (dailyNutriCols.length > 0 && !dailyNutriCols.some((col) => col.name === "direct_kcal")) {
  db.exec("ALTER TABLE daily_nutrition ADD COLUMN direct_kcal REAL;");
}
if (
  dailyNutriCols.length > 0 &&
  !dailyNutriCols.some((col) => col.name === "deduct_sport_steps")
) {
  db.exec("ALTER TABLE daily_nutrition ADD COLUMN deduct_sport_steps INTEGER;");
}

// Seed idempotent : config Coach IA par défaut (id = 1)
db.prepare(`
  INSERT OR IGNORE INTO ai_settings (id, provider, api_key, base_url, model)
  VALUES (1, 'manual', NULL, NULL, NULL)
`).run();

// Seed idempotent : profil nutritionnel par défaut (id = 1)
db.prepare(`
  INSERT OR IGNORE INTO nutrition_settings (
    id, sex, birth_date, height_cm, postural_profile, default_daily_steps, auto_deduct_sport_steps, default_target_delta_kcal
  ) VALUES (1, 'homme', '1990-01-01', 175, 'sédentaire', 0, 1, 0)
`).run();

// Seed idempotent : profil physiologique par défaut (id = 1)
db.prepare(`
  INSERT OR IGNORE INTO user_settings (
    id, ftp_watts, lthr_bpm, max_hr_bpm, resting_hr_bpm,
    threshold_pace_sec_per_km, swim_css_sec_per_100m, weight_kg
  ) VALUES (1, 260, 172, 192, 48, 255, 105, 70)
`).run();

// Seed idempotent : bibliothèque musculation / mobilité (0 séance dans workouts)
const defaultExercises = [
  ["Back Squat Barre", "strength", "Quadriceps / Fessiers", 4, "6-8", "Tempo contrôlé en descente, poussée explosive"],
  ["Soulevé de Terre Roumain (RDL)", "strength", "Ischio-jambiers / Chaîne postérieure", 3, "8-10", "Dos neutre, étirement contrôlé des ischios"],
  ["Fentes Bulgares Haltères", "strength", "Unilatéral Membres Inférieurs", 3, "8 / jambe", "Stabilité genou et bassin"],
  ["Mollets Debout (Élévations)", "strength", "Triceps sural / Tendon d'Achille", 4, "12-15", "Pause 2s en bas pour la rigidité tendineuse"],
  ["Gainage Planche Frontale & Latérale", "strength", "Sangle abdominale / Core", 3, "45s / côté", "Rétroversion du bassin"],
  ["Tirage Horizontal / Rowing", "strength", "Dos / Postural", 3, "10-12", "Fixation des omoplates"],
  ["Développé Couché Haltères", "strength", "Pectoraux / Épaules", 3, "8-10", null],
  ["90/90 Hip Switch", "mobility", "Hanches (Rotation interne/externe)", 3, "10 transitions", "Buste droit, mouvement lent sans à-coup"],
  ["World's Greatest Stretch", "mobility", "Chaîne complète / Thoracique / Fléchisseurs", 2, "6 / côté", "Ouverture thoracique complète"],
  ["Dorsiflexion Cheville au Mur", "mobility", "Chevilles", 3, "12 / côté", "Talon ancré au sol"],
  ["Cat-Cow & Extension Thoracique", "mobility", "Rachis dorsal / Lombaires", 2, "10 cycles", "Respiration profonde synchronisée"],
];

const insertExercise = db.prepare(`
  INSERT OR IGNORE INTO exercises (name, discipline, muscle_group, default_sets, default_reps, notes)
  VALUES (?, ?, ?, ?, ?, ?)
`);

const seedTx = db.transaction((rows) => {
  for (const row of rows) {
    insertExercise.run(...row);
  }
});
seedTx(defaultExercises);

db.close();
console.log(`[PlanSport] Base SQLite prête : ${dbPath}`);
