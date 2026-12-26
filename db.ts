import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
export const DB_PATH = process.env.CLINIC_DB_PATH
  ? path.resolve(process.env.CLINIC_DB_PATH)
  : path.resolve(DATA_DIR, 'paksoft-clinic.sqlite');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });

let _db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!_db) {
    _db = new DatabaseSync(DB_PATH);
    _db.exec('PRAGMA foreign_keys = ON;');
    _db.exec('PRAGMA journal_mode = WAL;');
    _db.exec('PRAGMA synchronous = NORMAL;');
    initSchema(_db);
    runMigrations(_db);
    seedDefaults(_db);
  }
  return _db;
}

export function closeDb(): void {
  if (_db) {
    _db.close();
    _db = null;
  }
}

export function reloadDb(): DatabaseSync {
  closeDb();
  return getDb();
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      label_ur TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      permissions_json TEXT NOT NULL DEFAULT '[]',
      is_system INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      role_id INTEGER NOT NULL,
      doctor_id INTEGER DEFAULT NULL,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT DEFAULT NULL,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT DEFAULT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (role_id) REFERENCES roles(id)
    );

    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      name_ur TEXT NOT NULL DEFAULT '',
      token_prefix TEXT NOT NULL DEFAULT 'G',
      description TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_number TEXT NOT NULL UNIQUE,
      room_name TEXT NOT NULL,
      department_id INTEGER,
      floor TEXT DEFAULT 'Ground Floor',
      status TEXT NOT NULL DEFAULT 'available',
      FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS doctors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      full_name_ur TEXT DEFAULT '',
      qualifications TEXT DEFAULT '',
      specialization TEXT DEFAULT '',
      experience_years INTEGER NOT NULL DEFAULT 0,
      department_id INTEGER,
      room_id INTEGER,
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      consultation_fee REAL NOT NULL DEFAULT 0,
      commission_percent REAL NOT NULL DEFAULT 0,
      token_prefix TEXT NOT NULL DEFAULT 'D',
      available_days TEXT DEFAULT 'Mon,Tue,Wed,Thu,Fri,Sat',
      timing_start TEXT DEFAULT '09:00',
      timing_end TEXT DEFAULT '17:00',
      status TEXT NOT NULL DEFAULT 'available',
      bio TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      designation TEXT NOT NULL,
      department_id INTEGER,
      phone TEXT DEFAULT '',
      cnic TEXT DEFAULT '',
      monthly_salary REAL NOT NULL DEFAULT 0,
      duty_shift TEXT DEFAULT 'Morning',
      join_date TEXT NOT NULL,
      address TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS patients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      guardian_name TEXT DEFAULT '',
      gender TEXT NOT NULL DEFAULT 'Male',
      date_of_birth TEXT DEFAULT '',
      age_years INTEGER DEFAULT NULL,
      phone TEXT NOT NULL,
      whatsapp TEXT DEFAULT '',
      address TEXT DEFAULT '',
      cnic TEXT DEFAULT '',
      blood_group TEXT DEFAULT '',
      emergency_contact TEXT DEFAULT '',
      medical_history TEXT DEFAULT '',
      allergies TEXT DEFAULT '',
      existing_diseases TEXT DEFAULT '',
      current_medications TEXT DEFAULT '',
      photo_data TEXT DEFAULT '',
      registration_date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(phone);
    CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(full_name);

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_code TEXT NOT NULL UNIQUE,
      patient_id INTEGER NOT NULL,
      doctor_id INTEGER NOT NULL,
      department_id INTEGER,
      appointment_date TEXT NOT NULL,
      appointment_time TEXT NOT NULL,
      visit_type TEXT NOT NULL DEFAULT 'offline',
      status TEXT NOT NULL DEFAULT 'scheduled',
      reason TEXT DEFAULT '',
      reminder_sent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
      FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(appointment_date);

    CREATE TABLE IF NOT EXISTS tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_date TEXT NOT NULL,
      token_seq INTEGER NOT NULL,
      token_number TEXT NOT NULL,
      patient_id INTEGER,
      patient_name TEXT NOT NULL DEFAULT 'Walk-in Patient',
      doctor_id INTEGER NOT NULL,
      department_id INTEGER,
      room_id INTEGER,
      appointment_id INTEGER,
      token_type TEXT NOT NULL DEFAULT 'walk_in',
      priority INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'waiting',
      estimated_wait_min INTEGER NOT NULL DEFAULT 0,
      recall_count INTEGER NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      called_at TEXT DEFAULT NULL,
      completed_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE SET NULL,
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
      FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE SET NULL,
      FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tokens_date_doc ON tokens(token_date, doctor_id);
    CREATE INDEX IF NOT EXISTS idx_tokens_status ON tokens(status);

    CREATE TABLE IF NOT EXISTS consultations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      doctor_id INTEGER NOT NULL,
      token_id INTEGER,
      visit_date TEXT NOT NULL,
      complaints TEXT DEFAULT '',
      symptoms TEXT DEFAULT '',
      examination TEXT DEFAULT '',
      diagnosis TEXT DEFAULT '',
      blood_pressure TEXT DEFAULT '',
      temperature_f REAL DEFAULT NULL,
      pulse_bpm INTEGER DEFAULT NULL,
      spo2_percent REAL DEFAULT NULL,
      weight_kg REAL DEFAULT NULL,
      height_cm REAL DEFAULT NULL,
      bmi REAL DEFAULT NULL,
      medical_notes TEXT DEFAULT '',
      treatment_plan TEXT DEFAULT '',
      follow_up_date TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
      FOREIGN KEY (token_id) REFERENCES tokens(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_consultations_patient ON consultations(patient_id);

    CREATE TABLE IF NOT EXISTS prescriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rx_code TEXT NOT NULL UNIQUE,
      patient_id INTEGER NOT NULL,
      doctor_id INTEGER NOT NULL,
      consultation_id INTEGER,
      diagnosis TEXT DEFAULT '',
      advice TEXT DEFAULT '',
      follow_up_date TEXT DEFAULT '',
      approved_by_doctor INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
      FOREIGN KEY (consultation_id) REFERENCES consultations(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS prescription_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      prescription_id INTEGER NOT NULL,
      medicine_name TEXT NOT NULL,
      strength TEXT DEFAULT '',
      dosage TEXT DEFAULT '',
      frequency TEXT DEFAULT '',
      duration TEXT DEFAULT '',
      food_instruction TEXT DEFAULT 'After food',
      quantity INTEGER NOT NULL DEFAULT 1,
      instructions TEXT DEFAULT '',
      FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS prescription_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      template_name TEXT NOT NULL,
      diagnosis TEXT DEFAULT '',
      advice TEXT DEFAULT '',
      items_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      contact_person TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      address TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS medicines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT NOT NULL UNIQUE,
      barcode TEXT DEFAULT '',
      brand_name TEXT NOT NULL,
      generic_name TEXT DEFAULT '',
      category TEXT DEFAULT 'Tablet',
      strength TEXT DEFAULT '',
      batch_number TEXT DEFAULT '',
      expiry_date TEXT DEFAULT '',
      supplier_id INTEGER,
      purchase_price REAL NOT NULL DEFAULT 0,
      sale_price REAL NOT NULL DEFAULT 0,
      stock_qty INTEGER NOT NULL DEFAULT 0,
      reorder_level INTEGER NOT NULL DEFAULT 10,
      unit TEXT DEFAULT 'Pack',
      created_at TEXT NOT NULL,
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_medicines_name ON medicines(brand_name);
    CREATE INDEX IF NOT EXISTS idx_medicines_expiry ON medicines(expiry_date);

    CREATE TABLE IF NOT EXISTS pharmacy_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tx_code TEXT NOT NULL UNIQUE,
      tx_type TEXT NOT NULL,
      medicine_id INTEGER NOT NULL,
      patient_id INTEGER,
      supplier_id INTEGER,
      invoice_id INTEGER,
      quantity INTEGER NOT NULL,
      unit_price REAL NOT NULL,
      unit_cost REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      notes TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON DELETE CASCADE,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE SET NULL,
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS lab_tests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      test_code TEXT NOT NULL UNIQUE,
      test_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Hematology',
      price REAL NOT NULL DEFAULT 0,
      unit TEXT DEFAULT '',
      reference_range TEXT DEFAULT '',
      sample_type TEXT DEFAULT 'Blood',
      turnaround_hours INTEGER NOT NULL DEFAULT 24,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS lab_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT NOT NULL UNIQUE,
      patient_id INTEGER NOT NULL,
      doctor_id INTEGER,
      test_id INTEGER NOT NULL,
      sample_id TEXT DEFAULT '',
      sample_status TEXT NOT NULL DEFAULT 'pending',
      result_value TEXT DEFAULT '',
      unit TEXT DEFAULT '',
      reference_range TEXT DEFAULT '',
      is_abnormal INTEGER NOT NULL DEFAULT 0,
      remarks TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ordered',
      approved_by TEXT DEFAULT '',
      approved_at TEXT DEFAULT NULL,
      price REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE SET NULL,
      FOREIGN KEY (test_id) REFERENCES lab_tests(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT NOT NULL UNIQUE,
      patient_id INTEGER,
      doctor_id INTEGER,
      invoice_type TEXT NOT NULL DEFAULT 'consultation',
      subtotal REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      balance_amount REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      status TEXT NOT NULL DEFAULT 'unpaid',
      items_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT DEFAULT '',
      invoice_date TEXT NOT NULL,
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE SET NULL,
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date);

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      payment_type TEXT NOT NULL DEFAULT 'payment',
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      reference_no TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      payment_date TEXT NOT NULL,
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_date TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      notes TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL DEFAULT 'staff',
      entity_id INTEGER NOT NULL,
      person_name TEXT NOT NULL,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'present',
      check_in TEXT DEFAULT '',
      check_out TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      UNIQUE(entity_type, entity_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS leaves (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id INTEGER NOT NULL,
      leave_type TEXT NOT NULL DEFAULT 'Casual',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      reason TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payroll (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id INTEGER NOT NULL,
      pay_month TEXT NOT NULL,
      basic_salary REAL NOT NULL DEFAULT 0,
      bonus REAL NOT NULL DEFAULT 0,
      advance_deduction REAL NOT NULL DEFAULT 0,
      other_deduction REAL NOT NULL DEFAULT 0,
      net_salary REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      paid_date TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      username TEXT NOT NULL DEFAULT 'system',
      action TEXT NOT NULL,
      module TEXT NOT NULL,
      details TEXT DEFAULT '',
      ip_address TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS backups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_name TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      backup_type TEXT NOT NULL DEFAULT 'manual',
      notes TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS message_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel TEXT NOT NULL DEFAULT 'whatsapp',
      template_type TEXT NOT NULL DEFAULT 'custom',
      language TEXT NOT NULL DEFAULT 'en',
      patient_id INTEGER,
      recipient_name TEXT DEFAULT '',
      phone TEXT NOT NULL,
      message_body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'manual_shared',
      provider_response TEXT DEFAULT '',
      consent_confirmed INTEGER NOT NULL DEFAULT 1,
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_message_logs_created ON message_logs(created_at);
  `);
}

function addColumnIfMissing(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function runMigrations(db: DatabaseSync): void {
  // Patient profile extensions & optimistic concurrency lock version
  addColumnIfMissing(db, 'patients', 'patient_type', "TEXT NOT NULL DEFAULT 'Regular'");
  addColumnIfMissing(db, 'patients', 'notes', "TEXT DEFAULT ''");
  addColumnIfMissing(db, 'patients', 'updated_at', "TEXT DEFAULT ''");
  addColumnIfMissing(db, 'patients', 'version', 'INTEGER NOT NULL DEFAULT 1');

  // Doctor profile extensions (PMDC number & photo)
  addColumnIfMissing(db, 'doctors', 'pmdc_number', "TEXT DEFAULT ''");
  addColumnIfMissing(db, 'doctors', 'photo_data', "TEXT DEFAULT ''");

  // Consultation extensions (Respiratory Rate & Advice)
  addColumnIfMissing(db, 'consultations', 'respiratory_rate', 'INTEGER DEFAULT NULL');
  addColumnIfMissing(db, 'consultations', 'advice', "TEXT DEFAULT ''");

  // Prescription item generic name
  addColumnIfMissing(db, 'prescription_items', 'generic_name', "TEXT DEFAULT ''");

  // Pharmacy manufacturer field
  addColumnIfMissing(db, 'medicines', 'manufacturer', "TEXT DEFAULT ''");

  // Ensure existing databases have 'messages' permission on relevant roles
  const rolesToGrant = ['Clinic Owner', 'Receptionist', 'Doctor', 'Lab Technician', 'Accountant'];
  const getRole = db.prepare('SELECT id, permissions_json FROM roles WHERE name = ?');
  const updateRole = db.prepare('UPDATE roles SET permissions_json = ? WHERE id = ?');
  for (const rName of rolesToGrant) {
    const r = getRole.get(rName) as { id: number; permissions_json: string } | undefined;
    if (!r) continue;
    try {
      const perms = JSON.parse(r.permissions_json || '[]') as string[];
      if (!perms.includes('*') && !perms.includes('messages')) {
        perms.push('messages');
        updateRole.run(JSON.stringify(perms), r.id);
      }
    } catch {
      // Ignore malformed JSON
    }
  }
}

function seedDefaults(db: DatabaseSync): void {
  const now = nowIso();

  // 1. Seed system roles (9 roles required)
  const roleCount = (db.prepare('SELECT COUNT(*) as c FROM roles').get() as { c: number }).c;
  if (roleCount === 0) {
    const insertRole = db.prepare(
      'INSERT INTO roles (name, label_ur, description, permissions_json, is_system) VALUES (?, ?, ?, ?, 1)'
    );
    const roles: Array<[string, string, string, string[]]> = [
      ['Super Administrator', 'سپر ایڈمنسٹریٹر', 'Full system control across all modules, security, backups, and users.', ['*']],
      ['Clinic Owner', 'کلینک اونر', 'Executive oversight, reports, financials, HR, settings, and clinic operations.', ['dashboard', 'patients', 'tokens', 'doctors', 'appointments', 'consultations', 'prescriptions', 'pharmacy', 'lab', 'billing', 'hr', 'departments', 'reports', 'messages', 'settings', 'backups']],
      ['Receptionist', 'ریسپشنسٹ', 'Patient registration, appointments, token queue, voice calling, and consultation billing.', ['dashboard', 'patients', 'tokens', 'appointments', 'billing', 'messages', 'doctors_view', 'departments_view']],
      ['Doctor', 'ڈاکٹر', 'Consultations, EMR vitals, digital prescriptions, lab ordering, and own token queue.', ['dashboard', 'patients', 'tokens', 'appointments', 'consultations', 'prescriptions', 'lab', 'messages', 'doctors_view']],
      ['Nurse', 'نرس', 'Vitals intake, patient care support, appointments, and queue assistance.', ['dashboard', 'patients', 'tokens', 'appointments', 'consultations']],
      ['Pharmacist', 'فارماسسٹ', 'Medicine inventory, stock adjustments, suppliers, dispensing sales, returns, and expiry alerts.', ['dashboard', 'pharmacy', 'patients_view', 'billing', 'reports']],
      ['Lab Technician', 'لیب ٹیکنیشن', 'Sample collection, tracking, test result entry, approval, and lab reports.', ['dashboard', 'lab', 'patients_view', 'messages', 'reports']],
      ['Accountant', 'اکاؤنٹنٹ', 'Invoices, payments, refunds, expenses, cashbook, commissions, payroll, and financial reports.', ['dashboard', 'billing', 'hr', 'messages', 'reports', 'patients_view']],
      ['Staff', 'اسٹاف', 'Basic clinic attendance and read-only queue support.', ['dashboard', 'tokens_view']],
    ];
    for (const [name, ur, desc, perms] of roles) {
      insertRole.run(name, ur, desc, JSON.stringify(perms));
    }
  }

  // 2. Seed default clinic settings (branding, PKR, voice, token rules)
  const defaultSettings: Record<string, string> = {
    clinic_name: 'PakSoft Medical Center',
    clinic_name_ur: 'پاک سافٹ میڈیکل سینٹر',
    developer_brand: 'PakSoft Computers',
    owner_name: 'MD Muhammad Kamran',
    address: 'Main Boulevard, Medical Plaza, Lahore, Pakistan',
    phone: '+92-300-0000000',
    email: 'paksoft497@gmail.com',
    currency: 'PKR',
    language: 'en',
    theme_mode: 'light',
    date_format: 'DD/MM/YYYY',
    token_format: '{PREFIX}-{NUM}',
    token_start_number: '1',
    token_reset_daily: 'true',
    voice_enabled: 'true',
    voice_language: 'both',
    voice_name: '',
    voice_rate: '0.92',
    voice_volume: '1.0',
    voice_repeat: '2',
    voice_chime: 'true',
    voice_template_en: 'Token Number {TOKEN}, {PATIENT}, Room Number {ROOM}, please go to {DOCTOR}.',
    voice_template_ur: 'ٹوکن نمبر {TOKEN}، {PATIENT}، {DOCTOR} کے کمرہ نمبر {ROOM} میں تشریف لے جائیں۔',
    display_ticker_en: 'Welcome to PakSoft Medical Center · Please keep your token ready · Emergency cases are prioritized immediately.',
    display_ticker_ur: 'پاک سافٹ میڈیکل سینٹر میں خوش آمدید · براہ کرم اپنا ٹوکن تیار رکھیں · ایمرجنسی مریضوں کو ترجیح دی جاتی ہے۔',
    working_hours: '09:00 AM - 09:00 PM',
    receipt_footer: 'Thank you for visiting. Powered by PakSoft Computers.',
    prescription_header: 'Keep medicines out of reach of children. Follow clinician instructions.',
    session_lock_minutes: '30',
    backup_auto_schedule: 'daily',
    setup_claimed: 'false',
  };
  const upsertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)'
  );
  for (const [k, v] of Object.entries(defaultSettings)) {
    upsertSetting.run(k, v, now);
  }
  // Automatically upgrade unmodified legacy voice templates so patient name is always announced
  db.prepare("UPDATE settings SET value = ?, updated_at = ? WHERE key = 'voice_template_en' AND value = ?").run(
    defaultSettings.voice_template_en,
    now,
    'Token Number {TOKEN}, {ROOM}, {DOCTOR}, Please Come In.'
  );
  db.prepare("UPDATE settings SET value = ?, updated_at = ? WHERE key = 'voice_template_ur' AND value = ?").run(
    defaultSettings.voice_template_ur,
    now,
    'ٹوکن نمبر {TOKEN}، {DOCTOR} کے {ROOM} میں تشریف لے جائیں۔'
  );

  // 3. Seed 12 standard clinic departments (configuration data)
  const deptCount = (db.prepare('SELECT COUNT(*) as c FROM departments').get() as { c: number }).c;
  if (deptCount === 0) {
    const insertDept = db.prepare(
      'INSERT INTO departments (code, name, name_ur, token_prefix, description, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
    );
    const depts: Array<[string, string, string, string, string]> = [
      ['OPD', 'General OPD', 'جنرل او پی ڈی', 'G', 'General medical outpatient consultations'],
      ['DEN', 'Dental', 'ڈینٹل کلینک', 'D', 'Dental care and oral procedures'],
      ['PED', 'Pediatrics', 'بچوں کا وارڈ', 'P', 'Child health and immunizations'],
      ['GYN', 'Gynecology', 'گائناکولوجی', 'GY', 'Women health and obstetrics'],
      ['CAR', 'Cardiology', 'امراض قلب', 'C', 'Heart and vascular specialist care'],
      ['DER', 'Dermatology', 'جلدی امراض', 'DR', 'Skin, hair, and allergy care'],
      ['EYE', 'Eye Clinic', 'آنکھوں کا کلینک', 'E', 'Ophthalmology and vision testing'],
      ['ENT', 'ENT', 'ناک کان گلا', 'N', 'Ear, nose, and throat clinic'],
      ['ORT', 'Orthopedics', 'ہڈی و جوڑ', 'O', 'Bone, joint, and trauma care'],
      ['EMG', 'Emergency', 'ایمرجنسی', 'EM', 'Urgent and immediate emergency triage'],
      ['LAB', 'Laboratory', 'لیبارٹری', 'L', 'Pathology and diagnostic lab services'],
      ['PHR', 'Pharmacy', 'فارمیسی', 'RX', 'In-house medicine dispensary'],
    ];
    for (const [code, name, ur, prefix, desc] of depts) {
      insertDept.run(code, name, ur, prefix, desc, now);
    }
  }

  // 4. Seed basic room numbers (configuration)
  const roomCount = (db.prepare('SELECT COUNT(*) as c FROM rooms').get() as { c: number }).c;
  if (roomCount === 0) {
    const getDeptId = (code: string) =>
      (db.prepare('SELECT id FROM departments WHERE code = ?').get(code) as { id: number } | undefined)?.id ?? null;
    const insertRoom = db.prepare(
      'INSERT INTO rooms (room_number, room_name, department_id, floor, status) VALUES (?, ?, ?, ?, ?)'
    );
    insertRoom.run('1', 'Room 1 · General OPD', getDeptId('OPD'), 'Ground Floor', 'available');
    insertRoom.run('2', 'Room 2 · Consultation', getDeptId('CAR'), 'Ground Floor', 'available');
    insertRoom.run('3', 'Room 3 · Pediatrics', getDeptId('PED'), 'Ground Floor', 'available');
    insertRoom.run('4', 'Room 4 · Gynecology', getDeptId('GYN'), 'First Floor', 'available');
    insertRoom.run('5', 'Room 5 · Dental', getDeptId('DEN'), 'First Floor', 'available');
    insertRoom.run('6', 'Emergency Bay', getDeptId('EMG'), 'Ground Floor', 'available');
    insertRoom.run('LAB-1', 'Diagnostic Lab', getDeptId('LAB'), 'Ground Floor', 'available');
  }

  // 5. Seed standard lab test catalog (reference catalog, no fake patient orders)
  const labCount = (db.prepare('SELECT COUNT(*) as c FROM lab_tests').get() as { c: number }).c;
  if (labCount === 0) {
    const insertLab = db.prepare(
      'INSERT INTO lab_tests (test_code, test_name, category, price, unit, reference_range, sample_type, turnaround_hours) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const catalog: Array<[string, string, string, number, string, string, string, number]> = [
      ['CBC', 'Complete Blood Count (CBC)', 'Hematology', 900, 'x10⁹/L', 'WBC 4.0-11.0 | Hb 12-17 g/dL', 'Whole Blood (EDTA)', 4],
      ['FBS', 'Fasting Blood Sugar', 'Biochemistry', 350, 'mg/dL', '70 - 100', 'Plasma / Serum', 2],
      ['HBA1C', 'HbA1c (Glycated Hemoglobin)', 'Biochemistry', 1600, '%', '4.0 - 5.6', 'Whole Blood (EDTA)', 6],
      ['LFT', 'Liver Function Test (LFT)', 'Biochemistry', 1500, 'U/L', 'ALT 7-56 | Bilirubin 0.1-1.2', 'Serum', 6],
      ['RFT', 'Renal Function Test (RFT)', 'Biochemistry', 1200, 'mg/dL', 'Creatinine 0.6-1.2 | Urea 15-45', 'Serum', 6],
      ['LIPID', 'Lipid Profile', 'Biochemistry', 1800, 'mg/dL', 'Total Chol < 200 | LDL < 100', 'Serum (Fasting)', 6],
      ['TSH', 'Thyroid Stimulating Hormone (TSH)', 'Hormones', 1400, 'mIU/L', '0.4 - 4.0', 'Serum', 12],
      ['URINE', 'Urine Complete Examination', 'Microbiology', 400, 'HPF', 'Negative protein/glucose', 'Urine Sample', 2],
    ];
    for (const row of catalog) {
      insertLab.run(...row);
    }
  }
}

export function logAudit(
  db: DatabaseSync,
  userId: number | null,
  username: string,
  action: string,
  module: string,
  details = '',
  ipAddress = ''
): void {
  try {
    db.prepare(
      'INSERT INTO audit_logs (user_id, username, action, module, details, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(userId, username, action, module, details, ipAddress, nowIso());
  } catch {
    // Never interrupt clinical transaction if audit write fails
  }
}
