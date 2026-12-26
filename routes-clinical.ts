import type { Express, Response } from 'express';
import QRCode from 'qrcode';
import { type AuthedRequest, requireAuth, requirePermission } from './auth.ts';
import { getDb, logAudit, nowIso, todayIsoDate } from './db.ts';
import { buildPublicDisplayPayload } from './routes-core.ts';
import { broadcastEvent } from './ws.ts';

function nextCode(prefix: string, table: string, col: string): string {
  const db = getDb();
  const row = db.prepare(`SELECT COUNT(*) as c FROM ${table}`).get() as { c: number };
  const year = new Date().getFullYear();
  let seq = row.c + 1;
  while (true) {
    const candidate = `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
    const exists = db.prepare(`SELECT 1 FROM ${table} WHERE ${col} = ?`).get(candidate);
    if (!exists) return candidate;
    seq++;
  }
}

export function registerClinicalRoutes(app: Express): void {
  // === DEPARTMENTS & ROOMS ===
  app.get('/api/departments', requireAuth, (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const departments = db
      .prepare(
        `SELECT dp.*,
                (SELECT COUNT(*) FROM rooms WHERE department_id = dp.id) as room_count,
                (SELECT COUNT(*) FROM doctors WHERE department_id = dp.id) as doctor_count
         FROM departments dp
         ORDER BY dp.id ASC`
      )
      .all();
    res.json({ departments });
  });

  app.post('/api/departments', requireAuth, requirePermission('departments', 'settings'), (req: AuthedRequest, res: Response) => {
    const { code, name, name_ur, token_prefix, description } = req.body as Record<string, string>;
    if (!code?.trim() || !name?.trim()) {
      res.status(400).json({ error: 'Department code and name are required.' });
      return;
    }
    const db = getDb();
    try {
      const info = db
        .prepare('INSERT INTO departments (code, name, name_ur, token_prefix, description, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
        .run(code.trim().toUpperCase(), name.trim(), (name_ur || '').trim(), (token_prefix || code.slice(0, 2)).trim().toUpperCase(), (description || '').trim(), nowIso());
      logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_DEPARTMENT', 'departments', name.trim(), req.ip || '');
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    } catch {
      res.status(400).json({ error: 'Department code already exists.' });
    }
  });

  app.put('/api/departments/:id', requireAuth, requirePermission('departments', 'settings'), (req: AuthedRequest, res: Response) => {
    const { name, name_ur, token_prefix, description, is_active } = req.body as Record<string, string | number>;
    const db = getDb();
    db.prepare(
      'UPDATE departments SET name = COALESCE(?, name), name_ur = COALESCE(?, name_ur), token_prefix = COALESCE(?, token_prefix), description = COALESCE(?, description), is_active = COALESCE(?, is_active) WHERE id = ?'
    ).run(name ?? null, name_ur ?? null, token_prefix ?? null, description ?? null, typeof is_active === 'number' ? is_active : null, Number(req.params.id));
    res.json({ ok: true });
  });

  app.delete('/api/departments/:id', requireAuth, requirePermission('departments', 'settings'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    db.prepare('DELETE FROM departments WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  app.get('/api/rooms', requireAuth, (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const rooms = db
      .prepare(
        `SELECT r.*, dp.name as department_name
         FROM rooms r
         LEFT JOIN departments dp ON dp.id = r.department_id
         ORDER BY r.id ASC`
      )
      .all();
    res.json({ rooms });
  });

  app.post('/api/rooms', requireAuth, requirePermission('departments', 'settings'), (req: AuthedRequest, res: Response) => {
    const { room_number, room_name, department_id, floor } = req.body as {
      room_number?: string;
      room_name?: string;
      department_id?: number | null;
      floor?: string;
    };
    if (!room_number?.trim() || !room_name?.trim()) {
      res.status(400).json({ error: 'Room number and name are required.' });
      return;
    }
    const db = getDb();
    try {
      const info = db
        .prepare('INSERT INTO rooms (room_number, room_name, department_id, floor, status) VALUES (?, ?, ?, ?, ?)')
        .run(room_number.trim(), room_name.trim(), department_id || null, (floor || 'Ground Floor').trim(), 'available');
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    } catch {
      res.status(400).json({ error: 'Room number already exists.' });
    }
  });

  app.delete('/api/rooms/:id', requireAuth, requirePermission('departments', 'settings'), (req: AuthedRequest, res: Response) => {
    getDb().prepare('DELETE FROM rooms WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  // === DOCTORS ===
  app.get('/api/doctors', requireAuth, (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const today = todayIsoDate();
    const doctors = db
      .prepare(
        `SELECT d.*, dp.name as department_name, dp.name_ur as department_name_ur,
                r.room_number, r.room_name,
                (SELECT COUNT(*) FROM tokens WHERE doctor_id = d.id AND token_date = ?) as today_tokens,
                (SELECT COUNT(*) FROM tokens WHERE doctor_id = d.id AND token_date = ? AND status = 'waiting') as waiting_tokens,
                (SELECT COALESCE(SUM(total_amount), 0) FROM invoices WHERE doctor_id = d.id AND invoice_type = 'consultation') as total_revenue
         FROM doctors d
         LEFT JOIN departments dp ON dp.id = d.department_id
         LEFT JOIN rooms r ON r.id = d.room_id
         ORDER BY d.id ASC`
      )
      .all(today, today);
    res.json({ doctors });
  });

  app.post('/api/doctors', requireAuth, requirePermission('doctors', 'settings'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, string | number | undefined>;
    if (!b.full_name || String(b.full_name).trim().length < 2) {
      res.status(400).json({ error: 'Doctor full name is required.' });
      return;
    }
    const db = getDb();
    const code = nextCode('DR', 'doctors', 'code');
    const info = db
      .prepare(
        `INSERT INTO doctors (code, full_name, full_name_ur, qualifications, specialization, pmdc_number, experience_years, department_id, room_id, phone, email, consultation_fee, commission_percent, token_prefix, available_days, timing_start, timing_end, status, bio, photo_data, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        code,
        String(b.full_name).trim(),
        String(b.full_name_ur || '').trim(),
        String(b.qualifications || '').trim(),
        String(b.specialization || 'General Physician').trim(),
        String(b.pmdc_number || '').trim(),
        Number(b.experience_years || 0),
        b.department_id ? Number(b.department_id) : null,
        b.room_id ? Number(b.room_id) : null,
        String(b.phone || '').trim(),
        String(b.email || '').trim(),
        Number(b.consultation_fee || 0),
        Number(b.commission_percent || 0),
        String(b.token_prefix || 'D').trim().toUpperCase(),
        String(b.available_days || 'Mon,Tue,Wed,Thu,Fri,Sat'),
        String(b.timing_start || '09:00'),
        String(b.timing_end || '17:00'),
        String(b.status || 'available'),
        String(b.bio || '').trim(),
        String(b.photo_data || ''),
        nowIso()
      );
    logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_DOCTOR', 'doctors', `${code} ${b.full_name}`, req.ip || '');
    broadcastEvent('display:refresh', buildPublicDisplayPayload());
    res.status(201).json({ id: Number(info.lastInsertRowid), code });
  });

  app.put('/api/doctors/:id', requireAuth, requirePermission('doctors', 'settings'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, string | number | undefined>;
    const id = Number(req.params.id);
    const db = getDb();
    db.prepare(
      `UPDATE doctors SET
        full_name = COALESCE(?, full_name),
        full_name_ur = COALESCE(?, full_name_ur),
        qualifications = COALESCE(?, qualifications),
        specialization = COALESCE(?, specialization),
        pmdc_number = COALESCE(?, pmdc_number),
        experience_years = COALESCE(?, experience_years),
        department_id = COALESCE(?, department_id),
        room_id = COALESCE(?, room_id),
        phone = COALESCE(?, phone),
        email = COALESCE(?, email),
        consultation_fee = COALESCE(?, consultation_fee),
        commission_percent = COALESCE(?, commission_percent),
        token_prefix = COALESCE(?, token_prefix),
        available_days = COALESCE(?, available_days),
        timing_start = COALESCE(?, timing_start),
        timing_end = COALESCE(?, timing_end),
        status = COALESCE(?, status),
        bio = COALESCE(?, bio),
        photo_data = COALESCE(?, photo_data)
       WHERE id = ?`
    ).run(
      b.full_name ?? null,
      b.full_name_ur ?? null,
      b.qualifications ?? null,
      b.specialization ?? null,
      b.pmdc_number ?? null,
      b.experience_years !== undefined ? Number(b.experience_years) : null,
      b.department_id !== undefined ? (b.department_id ? Number(b.department_id) : null) : null,
      b.room_id !== undefined ? (b.room_id ? Number(b.room_id) : null) : null,
      b.phone ?? null,
      b.email ?? null,
      b.consultation_fee !== undefined ? Number(b.consultation_fee) : null,
      b.commission_percent !== undefined ? Number(b.commission_percent) : null,
      b.token_prefix ? String(b.token_prefix).toUpperCase() : null,
      b.available_days ?? null,
      b.timing_start ?? null,
      b.timing_end ?? null,
      b.status ?? null,
      b.bio ?? null,
      b.photo_data ?? null,
      id
    );
    broadcastEvent('display:refresh', buildPublicDisplayPayload());
    res.json({ ok: true });
  });

  app.delete('/api/doctors/:id', requireAuth, requirePermission('doctors', 'settings'), (req: AuthedRequest, res: Response) => {
    getDb().prepare('DELETE FROM doctors WHERE id = ?').run(Number(req.params.id));
    broadcastEvent('display:refresh', buildPublicDisplayPayload());
    res.json({ ok: true });
  });

  // === PATIENTS ===
  app.get('/api/patients', requireAuth, requirePermission('patients', 'patients_view'), (req: AuthedRequest, res: Response) => {
    const q = String(req.query.q || '').trim();
    const db = getDb();
    if (q) {
      const like = `%${q}%`;
      const patients = db
        .prepare(
          `SELECT * FROM patients
           WHERE full_name LIKE ? OR patient_code LIKE ? OR phone LIKE ? OR cnic LIKE ?
           ORDER BY id DESC LIMIT 150`
        )
        .all(like, like, like, like);
      res.json({ patients });
      return;
    }
    const patients = db.prepare('SELECT * FROM patients ORDER BY id DESC LIMIT 200').all();
    res.json({ patients });
  });

  app.get('/api/patients/:id', requireAuth, requirePermission('patients', 'patients_view'), async (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const db = getDb();
    const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!patient) {
      res.status(404).json({ error: 'Patient not found.' });
      return;
    }
    const consultations = db
      .prepare(
        `SELECT c.*, d.full_name as doctor_name
         FROM consultations c
         JOIN doctors d ON d.id = c.doctor_id
         WHERE c.patient_id = ?
         ORDER BY c.id DESC`
      )
      .all(id);
    const prescriptions = db
      .prepare(
        `SELECT p.*, d.full_name as doctor_name
         FROM prescriptions p
         JOIN doctors d ON d.id = p.doctor_id
         WHERE p.patient_id = ?
         ORDER BY p.id DESC`
      )
      .all(id) as Array<{ id: number }>;
    const rxWithItems = prescriptions.map((rx) => ({
      ...rx,
      items: db.prepare('SELECT * FROM prescription_items WHERE prescription_id = ?').all(rx.id),
    }));
    const invoices = db.prepare('SELECT * FROM invoices WHERE patient_id = ? ORDER BY id DESC').all(id);
    const labOrders = db
      .prepare(
        `SELECT lo.*, lt.test_name, lt.category
         FROM lab_orders lo
         JOIN lab_tests lt ON lt.id = lo.test_id
         WHERE lo.patient_id = ?
         ORDER BY lo.id DESC`
      )
      .all(id);
    const tokens = db
      .prepare(
        `SELECT t.*, d.full_name as doctor_name
         FROM tokens t
         JOIN doctors d ON d.id = t.doctor_id
         WHERE t.patient_id = ?
         ORDER BY t.id DESC LIMIT 30`
      )
      .all(id);

    const qrPayload = JSON.stringify({
      id: patient.patient_code,
      name: patient.full_name,
      phone: patient.phone,
      blood: patient.blood_group || '',
    });
    const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 180, margin: 1 });

    res.json({ patient, qrDataUrl, consultations, prescriptions: rxWithItems, invoices, labOrders, tokens });
  });

  app.post('/api/patients', requireAuth, requirePermission('patients'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, string | number | boolean | undefined>;
    const fullName = String(b.full_name || '').trim();
    const phone = String(b.phone || '').trim();
    if (!fullName || !phone) {
      res.status(400).json({ error: 'Patient full name and mobile number are required.' });
      return;
    }
    const db = getDb();
    // Duplicate detection warning unless user explicitly confirms force
    if (!b.allow_duplicate) {
      const dup = db
        .prepare('SELECT id, patient_code, full_name, phone FROM patients WHERE lower(full_name) = lower(?) AND phone = ?')
        .get(fullName, phone);
      if (dup) {
        res.status(409).json({
          error: 'A patient with the same name and mobile number already exists.',
          duplicate: dup,
        });
        return;
      }
    }
    const patientCode = nextCode('PS', 'patients', 'patient_code');
    const regDate = String(b.registration_date || todayIsoDate());
    const now = nowIso();
    const info = db
      .prepare(
        `INSERT INTO patients (patient_code, full_name, guardian_name, gender, date_of_birth, age_years, phone, whatsapp, address, cnic, blood_group, emergency_contact, patient_type, medical_history, allergies, existing_diseases, current_medications, notes, photo_data, registration_date, updated_at, version, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .run(
        patientCode,
        fullName,
        String(b.guardian_name || '').trim(),
        String(b.gender || 'Male'),
        String(b.date_of_birth || ''),
        b.age_years !== undefined && b.age_years !== '' ? Number(b.age_years) : null,
        phone,
        String(b.whatsapp || phone).trim(),
        String(b.address || '').trim(),
        String(b.cnic || '').trim(),
        String(b.blood_group || '').trim(),
        String(b.emergency_contact || '').trim(),
        String(b.patient_type || 'Regular').trim(),
        String(b.medical_history || '').trim(),
        String(b.allergies || '').trim(),
        String(b.existing_diseases || '').trim(),
        String(b.current_medications || '').trim(),
        String(b.notes || '').trim(),
        String(b.photo_data || ''),
        regDate,
        now,
        now
      );
    const id = Number(info.lastInsertRowid);
    logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_PATIENT', 'patients', `${patientCode} ${fullName}`, req.ip || '');
    res.status(201).json({ id, patient_code: patientCode, version: 1 });
  });

  app.put('/api/patients/:id', requireAuth, requirePermission('patients'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, string | number | undefined>;
    const db = getDb();
    const existing = db.prepare('SELECT version, full_name, updated_at FROM patients WHERE id = ?').get(id) as
      | { version: number; full_name: string; updated_at: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Patient not found.' });
      return;
    }
    // Optimistic locking prevents silent overwrites across multiple LAN/Wi-Fi devices
    if (b.version !== undefined && Number(b.version) !== Number(existing.version || 1)) {
      const latest = db.prepare('SELECT * FROM patients WHERE id = ?').get(id);
      res.status(409).json({
        error: 'This patient record was updated by another device. Please reload before saving.',
        conflict: true,
        latest,
      });
      return;
    }
    const now = nowIso();
    const nextVersion = (Number(existing.version) || 1) + 1;
    db.prepare(
      `UPDATE patients SET
        full_name = COALESCE(?, full_name),
        guardian_name = COALESCE(?, guardian_name),
        gender = COALESCE(?, gender),
        date_of_birth = COALESCE(?, date_of_birth),
        age_years = COALESCE(?, age_years),
        phone = COALESCE(?, phone),
        whatsapp = COALESCE(?, whatsapp),
        address = COALESCE(?, address),
        cnic = COALESCE(?, cnic),
        blood_group = COALESCE(?, blood_group),
        emergency_contact = COALESCE(?, emergency_contact),
        patient_type = COALESCE(?, patient_type),
        medical_history = COALESCE(?, medical_history),
        allergies = COALESCE(?, allergies),
        existing_diseases = COALESCE(?, existing_diseases),
        current_medications = COALESCE(?, current_medications),
        notes = COALESCE(?, notes),
        photo_data = COALESCE(?, photo_data),
        updated_at = ?,
        version = ?
       WHERE id = ?`
    ).run(
      b.full_name ?? null,
      b.guardian_name ?? null,
      b.gender ?? null,
      b.date_of_birth ?? null,
      b.age_years !== undefined && b.age_years !== '' ? Number(b.age_years) : null,
      b.phone ?? null,
      b.whatsapp ?? null,
      b.address ?? null,
      b.cnic ?? null,
      b.blood_group ?? null,
      b.emergency_contact ?? null,
      b.patient_type ?? null,
      b.medical_history ?? null,
      b.allergies ?? null,
      b.existing_diseases ?? null,
      b.current_medications ?? null,
      b.notes ?? null,
      b.photo_data ?? null,
      now,
      nextVersion,
      id
    );
    logAudit(db, req.authUser!.id, req.authUser!.username, 'UPDATE_PATIENT', 'patients', `Patient #${id} (v${nextVersion})`, req.ip || '');
    res.json({ ok: true, version: nextVersion, updated_at: now });
  });

  app.delete('/api/patients/:id', requireAuth, requirePermission('patients'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const force = req.query.force === 'true' || (req.body as { force?: boolean } | undefined)?.force === true;
    const db = getDb();
    const cCount = (db.prepare('SELECT COUNT(*) as c FROM consultations WHERE patient_id = ?').get(id) as { c: number }).c;
    const rxCount = (db.prepare('SELECT COUNT(*) as c FROM prescriptions WHERE patient_id = ?').get(id) as { c: number }).c;
    const invCount = (db.prepare('SELECT COUNT(*) as c FROM invoices WHERE patient_id = ?').get(id) as { c: number }).c;
    const labCount = (db.prepare('SELECT COUNT(*) as c FROM lab_orders WHERE patient_id = ?').get(id) as { c: number }).c;
    const totalLinked = cCount + rxCount + invCount + labCount;
    if (totalLinked > 0 && !force) {
      res.status(409).json({
        error: `This patient has ${totalLinked} linked clinical/billing record(s). Confirm deletion explicitly to proceed.`,
        linkedRecords: { consultations: cCount, prescriptions: rxCount, invoices: invCount, labOrders: labCount },
      });
      return;
    }
    db.prepare('DELETE FROM patients WHERE id = ?').run(id);
    logAudit(db, req.authUser!.id, req.authUser!.username, 'DELETE_PATIENT', 'patients', `Patient #${id} (forced=${force})`, req.ip || '');
    res.json({ ok: true });
  });

  // === APPOINTMENTS ===
  app.get('/api/appointments', requireAuth, requirePermission('appointments', 'tokens'), (req: AuthedRequest, res: Response) => {
    const dateFilter = String(req.query.date || '');
    const db = getDb();
    const sql = `
      SELECT a.*, p.full_name as patient_name, p.patient_code, p.phone as patient_phone, p.whatsapp as patient_whatsapp,
             d.full_name as doctor_name, dp.name as department_name
      FROM appointments a
      JOIN patients p ON p.id = a.patient_id
      JOIN doctors d ON d.id = a.doctor_id
      LEFT JOIN departments dp ON dp.id = a.department_id
      ${dateFilter ? 'WHERE a.appointment_date = ?' : ''}
      ORDER BY a.appointment_date DESC, a.appointment_time ASC
      LIMIT 200
    `;
    const appointments = dateFilter ? db.prepare(sql).all(dateFilter) : db.prepare(sql).all();
    res.json({ appointments });
  });

  app.post('/api/appointments', requireAuth, requirePermission('appointments'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, string | number | undefined>;
    if (!b.patient_id || !b.doctor_id || !b.appointment_date || !b.appointment_time) {
      res.status(400).json({ error: 'Patient, doctor, date, and time are required.' });
      return;
    }
    const db = getDb();
    // Prevent accidental double booking for the same doctor and time slot
    const slotConflict = db
      .prepare(
        `SELECT appointment_code FROM appointments
         WHERE doctor_id = ? AND appointment_date = ? AND appointment_time = ?
           AND status NOT IN ('cancelled', 'no_show')`
      )
      .get(Number(b.doctor_id), String(b.appointment_date), String(b.appointment_time)) as
      | { appointment_code: string }
      | undefined;
    if (slotConflict) {
      res.status(409).json({
        error: `This doctor already has an active appointment (${slotConflict.appointment_code}) at ${b.appointment_time} on ${b.appointment_date}. Choose another slot.`,
      });
      return;
    }
    const code = nextCode('APT', 'appointments', 'appointment_code');
    const info = db
      .prepare(
        `INSERT INTO appointments (appointment_code, patient_id, doctor_id, department_id, appointment_date, appointment_time, visit_type, status, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        code,
        Number(b.patient_id),
        Number(b.doctor_id),
        b.department_id ? Number(b.department_id) : null,
        String(b.appointment_date),
        String(b.appointment_time),
        String(b.visit_type || 'offline'),
        String(b.status || 'scheduled'),
        String(b.reason || '').trim(),
        nowIso()
      );
    logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_APPOINTMENT', 'appointments', code, req.ip || '');
    res.status(201).json({ id: Number(info.lastInsertRowid), appointment_code: code });
  });

  app.put('/api/appointments/:id', requireAuth, requirePermission('appointments'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, string | number | undefined>;
    const db = getDb();
    const cur = db.prepare('SELECT doctor_id, appointment_date, appointment_time FROM appointments WHERE id = ?').get(id) as
      | { doctor_id: number; appointment_date: string; appointment_time: string }
      | undefined;
    if (!cur) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const targetDate = String(b.appointment_date ?? cur.appointment_date);
    const targetTime = String(b.appointment_time ?? cur.appointment_time);
    const targetStatus = b.status ? String(b.status) : 'scheduled';
    if ((b.appointment_date || b.appointment_time) && !['cancelled', 'no_show'].includes(targetStatus)) {
      const slotConflict = db
        .prepare(
          `SELECT appointment_code FROM appointments
           WHERE doctor_id = ? AND appointment_date = ? AND appointment_time = ?
             AND id != ? AND status NOT IN ('cancelled', 'no_show')`
        )
        .get(cur.doctor_id, targetDate, targetTime, id) as { appointment_code: string } | undefined;
      if (slotConflict) {
        res.status(409).json({
          error: `Slot conflict: ${slotConflict.appointment_code} is already booked at ${targetTime} on ${targetDate}.`,
        });
        return;
      }
    }
    db.prepare(
      `UPDATE appointments SET
        appointment_date = COALESCE(?, appointment_date),
        appointment_time = COALESCE(?, appointment_time),
        status = COALESCE(?, status),
        reason = COALESCE(?, reason),
        reminder_sent = COALESCE(?, reminder_sent)
       WHERE id = ?`
    ).run(
      b.appointment_date ?? null,
      b.appointment_time ?? null,
      b.status ?? null,
      b.reason ?? null,
      b.reminder_sent !== undefined ? Number(b.reminder_sent) : null,
      id
    );
    res.json({ ok: true });
  });

  app.delete('/api/appointments/:id', requireAuth, requirePermission('appointments'), (req: AuthedRequest, res: Response) => {
    getDb().prepare('DELETE FROM appointments WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  // === TOKENS (with separate doctor series, priority, emergency, real-time WS + voice) ===
  app.get('/api/tokens', requireAuth, requirePermission('tokens', 'tokens_view'), (req: AuthedRequest, res: Response) => {
    const dateFilter = String(req.query.date || todayIsoDate());
    const doctorId = req.query.doctor_id ? Number(req.query.doctor_id) : null;
    const db = getDb();
    let sql = `
      SELECT t.*, d.full_name as doctor_name, d.full_name_ur as doctor_name_ur, d.consultation_fee,
             r.room_number, r.room_name, dp.name as department_name, dp.name_ur as department_name_ur,
             p.patient_code, p.phone as patient_phone
      FROM tokens t
      JOIN doctors d ON d.id = t.doctor_id
      LEFT JOIN rooms r ON r.id = t.room_id
      LEFT JOIN departments dp ON dp.id = t.department_id
      LEFT JOIN patients p ON p.id = t.patient_id
      WHERE t.token_date = ?
    `;
    const params: (string | number)[] = [dateFilter];
    if (doctorId) {
      sql += ' AND t.doctor_id = ?';
      params.push(doctorId);
    }
    sql += ' ORDER BY t.priority DESC, t.token_seq ASC';
    const tokens = db.prepare(sql).all(...params);
    res.json({ date: dateFilter, tokens });
  });

  app.post('/api/tokens', requireAuth, requirePermission('tokens'), (req: AuthedRequest, res: Response) => {
    const b = req.body as {
      doctor_id?: number;
      patient_id?: number | null;
      patient_name?: string;
      appointment_id?: number | null;
      token_type?: string;
      priority?: number;
      manual_number?: string;
      notes?: string;
    };
    if (!b.doctor_id) {
      res.status(400).json({ error: 'Doctor selection is required.' });
      return;
    }
    const db = getDb();
    const doc = db
      .prepare(
        `SELECT d.*, dp.token_prefix as dept_prefix
         FROM doctors d
         LEFT JOIN departments dp ON dp.id = d.department_id
         WHERE d.id = ?`
      )
      .get(Number(b.doctor_id)) as
      | { id: number; department_id: number | null; room_id: number | null; token_prefix: string; dept_prefix: string | null; full_name: string }
      | undefined;
    if (!doc) {
      res.status(404).json({ error: 'Doctor not found.' });
      return;
    }
    const today = todayIsoDate();
    const startNumRow = db.prepare("SELECT value FROM settings WHERE key = 'token_start_number'").get() as { value: string } | undefined;
    const formatRow = db.prepare("SELECT value FROM settings WHERE key = 'token_format'").get() as { value: string } | undefined;
    const startNum = Math.max(1, Number(startNumRow?.value || 1));
    const maxRow = db
      .prepare('SELECT MAX(token_seq) as m FROM tokens WHERE token_date = ? AND doctor_id = ?')
      .get(today, doc.id) as { m: number | null };
    const nextSeq = maxRow?.m ? maxRow.m + 1 : startNum;
    const prefix = (doc.token_prefix || doc.dept_prefix || 'T').toUpperCase();
    const padded = String(nextSeq).padStart(3, '0');
    const format = formatRow?.value || '{PREFIX}-{NUM}';
    const tokenNumber = b.manual_number?.trim()
      ? b.manual_number.trim().toUpperCase()
      : format.replace('{PREFIX}', prefix).replace('{NUM}', padded);

    let patientName = (b.patient_name || 'Walk-in Patient').trim();
    if (b.patient_id) {
      const p = db.prepare('SELECT full_name FROM patients WHERE id = ?').get(Number(b.patient_id)) as { full_name: string } | undefined;
      if (p) patientName = p.full_name;
    }

    const tokenType = b.token_type || 'walk_in';
    const priority = tokenType === 'emergency' ? 2 : tokenType === 'priority' ? 1 : Number(b.priority || 0);
    const waitingAhead = (db
      .prepare("SELECT COUNT(*) as c FROM tokens WHERE token_date = ? AND doctor_id = ? AND status = 'waiting'")
      .get(today, doc.id) as { c: number }).c;
    const estWait = priority >= 2 ? 0 : waitingAhead * 8;

    const info = db
      .prepare(
        `INSERT INTO tokens (token_date, token_seq, token_number, patient_id, patient_name, doctor_id, department_id, room_id, appointment_id, token_type, priority, status, estimated_wait_min, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?, ?, ?)`
      )
      .run(
        today,
        nextSeq,
        tokenNumber,
        b.patient_id ? Number(b.patient_id) : null,
        patientName,
        doc.id,
        doc.department_id,
        doc.room_id,
        b.appointment_id ? Number(b.appointment_id) : null,
        tokenType,
        priority,
        estWait,
        String(b.notes || '').trim(),
        nowIso()
      );

    if (b.appointment_id) {
      db.prepare("UPDATE appointments SET status = 'checked_in' WHERE id = ?").run(Number(b.appointment_id));
    }
    const id = Number(info.lastInsertRowid);
    logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_TOKEN', 'tokens', `${tokenNumber} for ${doc.full_name}`, req.ip || '');
    broadcastEvent('display:refresh', buildPublicDisplayPayload());
    res.status(201).json({ id, token_number: tokenNumber, estimated_wait_min: estWait });
  });

  // Token action: call, recall, consulting, complete, skip, cancel
  app.post('/api/tokens/:id/action', requireAuth, requirePermission('tokens'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const { action, customMessage } = req.body as { action?: string; customMessage?: string };
    const db = getDb();
    const token = db
      .prepare(
        `SELECT t.*, d.full_name as doctor_name, d.full_name_ur as doctor_name_ur,
                r.room_number, r.room_name, dp.name as department_name
         FROM tokens t
         JOIN doctors d ON d.id = t.doctor_id
         LEFT JOIN rooms r ON r.id = t.room_id
         LEFT JOIN departments dp ON dp.id = t.department_id
         WHERE t.id = ?`
      )
      .get(id) as
      | {
          id: number;
          token_number: string;
          patient_name: string;
          doctor_id: number;
          doctor_name: string;
          doctor_name_ur: string;
          room_number: string | null;
          room_name: string | null;
          department_name: string | null;
          recall_count: number;
          token_date: string;
        }
      | undefined;
    if (!token) {
      res.status(404).json({ error: 'Token not found.' });
      return;
    }

    const now = nowIso();
    let announce = false;
    if (action === 'call' || action === 'recall') {
      // Complete any previously calling token for same doctor if calling a new one
      if (action === 'call') {
        db.prepare(
          "UPDATE tokens SET status = 'completed', completed_at = ? WHERE token_date = ? AND doctor_id = ? AND status = 'calling' AND id != ?"
        ).run(now, token.token_date, token.doctor_id, token.id);
      }
      db.prepare('UPDATE tokens SET status = ?, called_at = ?, recall_count = recall_count + ? WHERE id = ?').run(
        'calling',
        now,
        action === 'recall' ? 1 : 0,
        token.id
      );
      announce = true;
    } else if (action === 'consulting') {
      db.prepare("UPDATE tokens SET status = 'consulting', called_at = COALESCE(called_at, ?) WHERE id = ?").run(now, token.id);
    } else if (action === 'complete') {
      db.prepare("UPDATE tokens SET status = 'completed', completed_at = ? WHERE id = ?").run(now, token.id);
    } else if (action === 'skip') {
      db.prepare("UPDATE tokens SET status = 'skipped' WHERE id = ?").run(token.id);
    } else if (action === 'cancel') {
      db.prepare("UPDATE tokens SET status = 'cancelled' WHERE id = ?").run(token.id);
    } else if (action === 'requeue') {
      db.prepare("UPDATE tokens SET status = 'waiting' WHERE id = ?").run(token.id);
    } else {
      res.status(400).json({ error: 'Unsupported token action.' });
      return;
    }

    const displayPayload = buildPublicDisplayPayload();
    broadcastEvent('display:refresh', displayPayload);

    if (announce) {
      broadcastEvent('token:announce', {
        tokenId: token.id,
        tokenNumber: token.token_number,
        patientName: token.patient_name || '',
        doctorName: token.doctor_name,
        doctorNameUr: token.doctor_name_ur || token.doctor_name,
        roomNumber: token.room_number || '01',
        roomName: token.room_name || `Room ${token.room_number || '01'}`,
        departmentName: token.department_name || '',
        customMessage: customMessage || '',
        isRecall: action === 'recall',
      });
    }
    logAudit(db, req.authUser!.id, req.authUser!.username, `TOKEN_${String(action).toUpperCase()}`, 'tokens', token.token_number, req.ip || '');
    res.json({ ok: true, announced: announce, display: displayPayload });
  });

  // Auto-call next waiting token for a doctor
  app.post('/api/tokens/call-next', requireAuth, requirePermission('tokens'), (req: AuthedRequest, res: Response) => {
    const { doctor_id } = req.body as { doctor_id?: number };
    const db = getDb();
    const today = todayIsoDate();
    const next = (doctor_id
      ? db
          .prepare(
            "SELECT * FROM tokens WHERE token_date = ? AND doctor_id = ? AND status = 'waiting' ORDER BY priority DESC, token_seq ASC LIMIT 1"
          )
          .get(today, Number(doctor_id))
      : db
          .prepare(
            "SELECT * FROM tokens WHERE token_date = ? AND status = 'waiting' ORDER BY priority DESC, token_seq ASC LIMIT 1"
          )
          .get(today)) as { id: number; doctor_id: number; token_number: string } | undefined;

    if (!next) {
      res.status(404).json({ error: 'No waiting tokens in queue.' });
      return;
    }
    const now = nowIso();
    db.prepare(
      "UPDATE tokens SET status = 'completed', completed_at = ? WHERE token_date = ? AND doctor_id = ? AND status = 'calling' AND id != ?"
    ).run(now, today, next.doctor_id, next.id);
    db.prepare("UPDATE tokens SET status = 'calling', called_at = ? WHERE id = ?").run(now, next.id);

    const enriched = db
      .prepare(
        `SELECT t.*, d.full_name as doctor_name, d.full_name_ur as doctor_name_ur, r.room_number, r.room_name
         FROM tokens t
         JOIN doctors d ON d.id = t.doctor_id
         LEFT JOIN rooms r ON r.id = t.room_id
         WHERE t.id = ?`
      )
      .get(next.id) as {
      id: number;
      token_number: string;
      patient_name: string;
      doctor_name: string;
      doctor_name_ur: string;
      room_number: string | null;
      room_name: string | null;
    };

    const displayPayload = buildPublicDisplayPayload();
    broadcastEvent('display:refresh', displayPayload);
    broadcastEvent('token:announce', {
      tokenId: enriched.id,
      tokenNumber: enriched.token_number,
      patientName: enriched.patient_name || '',
      doctorName: enriched.doctor_name,
      doctorNameUr: enriched.doctor_name_ur || enriched.doctor_name,
      roomNumber: enriched.room_number || '01',
      roomName: enriched.room_name || `Room ${enriched.room_number || '01'}`,
      isRecall: false,
    });
    res.json({ ok: true, token: enriched });
  });

  // Broadcast custom voice announcement over LAN speakers & TV display
  app.post('/api/tokens/announce-custom', requireAuth, requirePermission('tokens'), (req: AuthedRequest, res: Response) => {
    const { message, language } = req.body as { message?: string; language?: string };
    if (!message?.trim()) {
      res.status(400).json({ error: 'Announcement message is required.' });
      return;
    }
    broadcastEvent('token:announce', {
      tokenNumber: '',
      doctorName: '',
      roomNumber: '',
      customMessage: message.trim(),
      language: language || 'en',
    });
    res.json({ ok: true });
  });

  // === CONSULTATIONS (EMR) ===
  app.get('/api/consultations', requireAuth, requirePermission('consultations', 'patients_view'), (req: AuthedRequest, res: Response) => {
    const patientId = req.query.patient_id ? Number(req.query.patient_id) : null;
    const db = getDb();
    const sql = `
      SELECT c.*, p.full_name as patient_name, p.patient_code, d.full_name as doctor_name
      FROM consultations c
      JOIN patients p ON p.id = c.patient_id
      JOIN doctors d ON d.id = c.doctor_id
      ${patientId ? 'WHERE c.patient_id = ?' : ''}
      ORDER BY c.id DESC LIMIT 150
    `;
    const consultations = patientId ? db.prepare(sql).all(patientId) : db.prepare(sql).all();
    res.json({ consultations });
  });

  app.post('/api/consultations', requireAuth, requirePermission('consultations'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, string | number | undefined>;
    if (!b.patient_id || !b.doctor_id) {
      res.status(400).json({ error: 'Patient and doctor are required.' });
      return;
    }
    const weightKg = b.weight_kg ? Number(b.weight_kg) : null;
    const heightCm = b.height_cm ? Number(b.height_cm) : null;
    const bmi =
      weightKg && heightCm && heightCm > 0
        ? Number((weightKg / ((heightCm / 100) * (heightCm / 100))).toFixed(1))
        : null;
    const db = getDb();
    const info = db
      .prepare(
        `INSERT INTO consultations (patient_id, doctor_id, token_id, visit_date, complaints, symptoms, examination, diagnosis, blood_pressure, temperature_f, pulse_bpm, respiratory_rate, spo2_percent, weight_kg, height_cm, bmi, medical_notes, treatment_plan, advice, follow_up_date, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(b.patient_id),
        Number(b.doctor_id),
        b.token_id ? Number(b.token_id) : null,
        String(b.visit_date || todayIsoDate()),
        String(b.complaints || ''),
        String(b.symptoms || ''),
        String(b.examination || ''),
        String(b.diagnosis || ''),
        String(b.blood_pressure || ''),
        b.temperature_f ? Number(b.temperature_f) : null,
        b.pulse_bpm ? Number(b.pulse_bpm) : null,
        b.respiratory_rate ? Number(b.respiratory_rate) : null,
        b.spo2_percent ? Number(b.spo2_percent) : null,
        weightKg,
        heightCm,
        bmi,
        String(b.medical_notes || ''),
        String(b.treatment_plan || ''),
        String(b.advice || ''),
        String(b.follow_up_date || ''),
        nowIso()
      );
    if (b.token_id) {
      db.prepare("UPDATE tokens SET status = 'completed', completed_at = ? WHERE id = ?").run(nowIso(), Number(b.token_id));
      broadcastEvent('display:refresh', buildPublicDisplayPayload());
    }
    logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_CONSULTATION', 'consultations', `Patient #${b.patient_id}`, req.ip || '');
    res.status(201).json({ id: Number(info.lastInsertRowid), bmi });
  });

  // === PRESCRIPTIONS & TEMPLATES ===
  app.get('/api/prescriptions', requireAuth, requirePermission('prescriptions', 'consultations', 'patients_view'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const list = db
      .prepare(
        `SELECT p.*, pt.full_name as patient_name, pt.patient_code, pt.age_years, pt.gender,
                d.full_name as doctor_name, d.qualifications as doctor_qualifications, d.specialization as doctor_specialization
         FROM prescriptions p
         JOIN patients pt ON pt.id = p.patient_id
         JOIN doctors d ON d.id = p.doctor_id
         ORDER BY p.id DESC LIMIT 120`
      )
      .all() as Array<{ id: number }>;
    const prescriptions = list.map((rx) => ({
      ...rx,
      items: db.prepare('SELECT * FROM prescription_items WHERE prescription_id = ?').all(rx.id),
    }));
    res.json({ prescriptions });
  });

  app.post('/api/prescriptions', requireAuth, requirePermission('prescriptions'), (req: AuthedRequest, res: Response) => {
    const b = req.body as {
      patient_id?: number;
      doctor_id?: number;
      consultation_id?: number | null;
      diagnosis?: string;
      advice?: string;
      follow_up_date?: string;
      approved_by_doctor?: boolean;
      items?: Array<{
        medicine_name: string;
        generic_name?: string;
        strength?: string;
        dosage?: string;
        frequency?: string;
        duration?: string;
        food_instruction?: string;
        quantity?: number;
        instructions?: string;
      }>;
    };
    if (!b.patient_id || !b.doctor_id || !Array.isArray(b.items) || b.items.length === 0) {
      res.status(400).json({ error: 'Patient, doctor, and at least one medicine item are required.' });
      return;
    }
    if (!b.approved_by_doctor) {
      res.status(400).json({ error: 'Qualified clinician approval confirmation is required before saving a prescription.' });
      return;
    }
    const db = getDb();
    const rxCode = nextCode('RX', 'prescriptions', 'rx_code');
    const info = db
      .prepare(
        `INSERT INTO prescriptions (rx_code, patient_id, doctor_id, consultation_id, diagnosis, advice, follow_up_date, approved_by_doctor, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .run(
        rxCode,
        Number(b.patient_id),
        Number(b.doctor_id),
        b.consultation_id ? Number(b.consultation_id) : null,
        String(b.diagnosis || ''),
        String(b.advice || ''),
        String(b.follow_up_date || ''),
        nowIso()
      );
    const rxId = Number(info.lastInsertRowid);
    const insertItem = db.prepare(
      `INSERT INTO prescription_items (prescription_id, medicine_name, generic_name, strength, dosage, frequency, duration, food_instruction, quantity, instructions)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const item of b.items) {
      if (!item.medicine_name?.trim()) continue;
      insertItem.run(
        rxId,
        item.medicine_name.trim(),
        String(item.generic_name || ''),
        String(item.strength || ''),
        String(item.dosage || ''),
        String(item.frequency || ''),
        String(item.duration || ''),
        String(item.food_instruction || 'After food'),
        Number(item.quantity || 1),
        String(item.instructions || '')
      );
    }
    logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_PRESCRIPTION', 'prescriptions', rxCode, req.ip || '');
    res.status(201).json({ id: rxId, rx_code: rxCode });
  });

  app.put('/api/prescriptions/:id', requireAuth, requirePermission('prescriptions'), (req: AuthedRequest, res: Response) => {
    const rxId = Number(req.params.id);
    const b = req.body as {
      diagnosis?: string;
      advice?: string;
      follow_up_date?: string;
      approved_by_doctor?: boolean;
      items?: Array<{
        medicine_name: string;
        generic_name?: string;
        strength?: string;
        dosage?: string;
        frequency?: string;
        duration?: string;
        food_instruction?: string;
        quantity?: number;
        instructions?: string;
      }>;
    };
    if (!b.approved_by_doctor) {
      res.status(400).json({ error: 'Qualified clinician approval confirmation is required to save edits.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE prescriptions SET diagnosis = ?, advice = ?, follow_up_date = ?, approved_by_doctor = 1 WHERE id = ?').run(
        String(b.diagnosis || ''),
        String(b.advice || ''),
        String(b.follow_up_date || ''),
        rxId
      );
      if (Array.isArray(b.items)) {
        db.prepare('DELETE FROM prescription_items WHERE prescription_id = ?').run(rxId);
        const insertItem = db.prepare(
          `INSERT INTO prescription_items (prescription_id, medicine_name, generic_name, strength, dosage, frequency, duration, food_instruction, quantity, instructions)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const item of b.items) {
          if (!item.medicine_name?.trim()) continue;
          insertItem.run(
            rxId,
            item.medicine_name.trim(),
            String(item.generic_name || ''),
            String(item.strength || ''),
            String(item.dosage || ''),
            String(item.frequency || ''),
            String(item.duration || ''),
            String(item.food_instruction || 'After food'),
            Number(item.quantity || 1),
            String(item.instructions || '')
          );
        }
      }
      db.exec('COMMIT');
      logAudit(db, req.authUser!.id, req.authUser!.username, 'UPDATE_PRESCRIPTION', 'prescriptions', `Rx #${rxId}`, req.ip || '');
      res.json({ ok: true });
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  });

  app.get('/api/prescription-templates', requireAuth, (_req: AuthedRequest, res: Response) => {
    const rows = getDb().prepare('SELECT * FROM prescription_templates ORDER BY id DESC').all() as Array<{
      id: number;
      template_name: string;
      diagnosis: string;
      advice: string;
      items_json: string;
    }>;
    res.json({
      templates: rows.map((r) => ({ ...r, items: JSON.parse(r.items_json || '[]') })),
    });
  });

  app.post('/api/prescription-templates', requireAuth, requirePermission('prescriptions'), (req: AuthedRequest, res: Response) => {
    const { template_name, diagnosis, advice, items } = req.body as {
      template_name?: string;
      diagnosis?: string;
      advice?: string;
      items?: unknown[];
    };
    if (!template_name?.trim()) {
      res.status(400).json({ error: 'Template name is required.' });
      return;
    }
    const info = getDb()
      .prepare('INSERT INTO prescription_templates (template_name, diagnosis, advice, items_json, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(template_name.trim(), String(diagnosis || ''), String(advice || ''), JSON.stringify(items || []), nowIso());
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  });

  app.delete('/api/prescription-templates/:id', requireAuth, requirePermission('prescriptions'), (req: AuthedRequest, res: Response) => {
    getDb().prepare('DELETE FROM prescription_templates WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });
}
