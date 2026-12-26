-- PakSoft Advanced Clinic Management System
-- Complete Normalized SQLite Relational Schema (Synced with server/db.ts)
-- Brand: PakSoft Computers | Owner: MD Muhammad Kamran | paksoft497@gmail.com
-- Note: Running the server automatically executes these tables, indexes, safe column migrations, and default seed roles/departments/lab catalog.

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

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
  pmdc_number TEXT DEFAULT '',
  photo_data TEXT DEFAULT '',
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
  patient_type TEXT NOT NULL DEFAULT 'Regular',
  notes TEXT DEFAULT '',
  photo_data TEXT DEFAULT '',
  registration_date TEXT NOT NULL,
  updated_at TEXT DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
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
  respiratory_rate INTEGER DEFAULT NULL,
  weight_kg REAL DEFAULT NULL,
  height_cm REAL DEFAULT NULL,
  bmi REAL DEFAULT NULL,
  medical_notes TEXT DEFAULT '',
  treatment_plan TEXT DEFAULT '',
  advice TEXT DEFAULT '',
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
  generic_name TEXT DEFAULT '',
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
  manufacturer TEXT DEFAULT '',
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
