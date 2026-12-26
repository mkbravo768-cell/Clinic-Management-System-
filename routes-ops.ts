import type { Express, Response } from 'express';
import { type AuthedRequest, requireAuth, requirePermission } from './auth.ts';
import { getDb, logAudit, nowIso, todayIsoDate } from './db.ts';

function nextSeqCode(prefix: string, table: string, col: string): string {
  const db = getDb();
  const row = db.prepare(`SELECT COUNT(*) as c FROM ${table}`).get() as { c: number };
  const year = new Date().getFullYear();
  let seq = row.c + 1;
  while (true) {
    const candidate = `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
    if (!db.prepare(`SELECT 1 FROM ${table} WHERE ${col} = ?`).get(candidate)) return candidate;
    seq++;
  }
}

export function registerOpsRoutes(app: Express): void {
  // === PHARMACY: Suppliers, Medicines, Transactions, Alerts & Valuation ===
  app.get('/api/pharmacy/suppliers', requireAuth, requirePermission('pharmacy'), (_req: AuthedRequest, res: Response) => {
    const suppliers = getDb().prepare('SELECT * FROM suppliers ORDER BY id DESC').all();
    res.json({ suppliers });
  });

  app.post('/api/pharmacy/suppliers', requireAuth, requirePermission('pharmacy'), (req: AuthedRequest, res: Response) => {
    const { name, contact_person, phone, email, address } = req.body as Record<string, string>;
    if (!name?.trim()) {
      res.status(400).json({ error: 'Supplier name is required.' });
      return;
    }
    const info = getDb()
      .prepare('INSERT INTO suppliers (name, contact_person, phone, email, address, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(name.trim(), (contact_person || '').trim(), (phone || '').trim(), (email || '').trim(), (address || '').trim(), nowIso());
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  });

  app.get('/api/pharmacy/medicines', requireAuth, requirePermission('pharmacy', 'prescriptions', 'consultations'), (req: AuthedRequest, res: Response) => {
    const q = String(req.query.q || '').trim();
    const db = getDb();
    let sql = `
      SELECT m.*, s.name as supplier_name
      FROM medicines m
      LEFT JOIN suppliers s ON s.id = m.supplier_id
    `;
    const params: string[] = [];
    if (q) {
      const like = `%${q}%`;
      sql += ' WHERE m.brand_name LIKE ? OR m.generic_name LIKE ? OR m.barcode LIKE ? OR m.sku LIKE ?';
      params.push(like, like, like, like);
    }
    sql += ' ORDER BY m.brand_name ASC';
    const medicines = db.prepare(sql).all(...params) as Array<{
      stock_qty: number;
      purchase_price: number;
      sale_price: number;
      reorder_level: number;
      expiry_date: string;
    }>;

    const soonDate = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    const stockValuation = medicines.reduce((acc, m) => acc + m.stock_qty * m.purchase_price, 0);
    const retailValuation = medicines.reduce((acc, m) => acc + m.stock_qty * m.sale_price, 0);
    const lowStockCount = medicines.filter((m) => m.stock_qty <= m.reorder_level).length;
    const expiringCount = medicines.filter((m) => m.expiry_date && m.expiry_date <= soonDate).length;

    res.json({
      medicines,
      summary: { stockValuation, retailValuation, lowStockCount, expiringCount, totalItems: medicines.length },
    });
  });

  app.post('/api/pharmacy/medicines', requireAuth, requirePermission('pharmacy'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, string | number | undefined>;
    if (!b.brand_name || !String(b.brand_name).trim()) {
      res.status(400).json({ error: 'Medicine brand name is required.' });
      return;
    }
    const db = getDb();
    const sku = String(b.sku || '').trim() || nextSeqCode('MED', 'medicines', 'sku');
    const info = db
      .prepare(
        `INSERT INTO medicines (sku, barcode, brand_name, generic_name, manufacturer, category, strength, batch_number, expiry_date, supplier_id, purchase_price, sale_price, stock_qty, reorder_level, unit, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sku,
        String(b.barcode || '').trim(),
        String(b.brand_name).trim(),
        String(b.generic_name || '').trim(),
        String(b.manufacturer || '').trim(),
        String(b.category || 'Tablet'),
        String(b.strength || '').trim(),
        String(b.batch_number || '').trim(),
        String(b.expiry_date || ''),
        b.supplier_id ? Number(b.supplier_id) : null,
        Number(b.purchase_price || 0),
        Number(b.sale_price || 0),
        Number(b.stock_qty || 0),
        Number(b.reorder_level || 10),
        String(b.unit || 'Pack'),
        nowIso()
      );
    logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_MEDICINE', 'pharmacy', String(b.brand_name), req.ip || '');
    res.status(201).json({ id: Number(info.lastInsertRowid), sku });
  });

  app.put('/api/pharmacy/medicines/:id', requireAuth, requirePermission('pharmacy'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, string | number | undefined>;
    const db = getDb();
    db.prepare(
      `UPDATE medicines SET
        brand_name = COALESCE(?, brand_name),
        generic_name = COALESCE(?, generic_name),
        manufacturer = COALESCE(?, manufacturer),
        category = COALESCE(?, category),
        strength = COALESCE(?, strength),
        batch_number = COALESCE(?, batch_number),
        expiry_date = COALESCE(?, expiry_date),
        barcode = COALESCE(?, barcode),
        supplier_id = COALESCE(?, supplier_id),
        purchase_price = COALESCE(?, purchase_price),
        sale_price = COALESCE(?, sale_price),
        reorder_level = COALESCE(?, reorder_level),
        unit = COALESCE(?, unit)
       WHERE id = ?`
    ).run(
      b.brand_name ?? null,
      b.generic_name ?? null,
      b.manufacturer ?? null,
      b.category ?? null,
      b.strength ?? null,
      b.batch_number ?? null,
      b.expiry_date ?? null,
      b.barcode ?? null,
      b.supplier_id !== undefined ? (b.supplier_id ? Number(b.supplier_id) : null) : null,
      b.purchase_price !== undefined ? Number(b.purchase_price) : null,
      b.sale_price !== undefined ? Number(b.sale_price) : null,
      b.reorder_level !== undefined ? Number(b.reorder_level) : null,
      b.unit ?? null,
      Number(req.params.id)
    );
    res.json({ ok: true });
  });

  app.get('/api/pharmacy/transactions', requireAuth, requirePermission('pharmacy', 'reports'), (_req: AuthedRequest, res: Response) => {
    const rows = getDb()
      .prepare(
        `SELECT pt.*, m.brand_name, m.strength, p.full_name as patient_name, s.name as supplier_name
         FROM pharmacy_transactions pt
         JOIN medicines m ON m.id = pt.medicine_id
         LEFT JOIN patients p ON p.id = pt.patient_id
         LEFT JOIN suppliers s ON s.id = pt.supplier_id
         ORDER BY pt.id DESC LIMIT 200`
      )
      .all();
    res.json({ transactions: rows });
  });

  // Sale, Purchase, Return, or Stock Adjustment with atomic stock deduction
  app.post('/api/pharmacy/transactions', requireAuth, requirePermission('pharmacy'), (req: AuthedRequest, res: Response) => {
    const b = req.body as {
      tx_type?: 'sale' | 'purchase' | 'return' | 'adjustment';
      medicine_id?: number;
      patient_id?: number | null;
      supplier_id?: number | null;
      quantity?: number;
      unit_price?: number;
      notes?: string;
      create_invoice?: boolean;
    };
    const qty = Math.abs(Number(b.quantity || 0));
    if (!b.medicine_id || !b.tx_type || qty <= 0) {
      res.status(400).json({ error: 'Transaction type, medicine, and positive quantity are required.' });
      return;
    }
    const db = getDb();
    const med = db.prepare('SELECT * FROM medicines WHERE id = ?').get(Number(b.medicine_id)) as
      | { id: number; brand_name: string; stock_qty: number; purchase_price: number; sale_price: number }
      | undefined;
    if (!med) {
      res.status(404).json({ error: 'Medicine not found.' });
      return;
    }
    let delta = 0;
    if (b.tx_type === 'sale') delta = -qty;
    else if (b.tx_type === 'purchase' || b.tx_type === 'return') delta = qty;
    else delta = Number(b.quantity); // adjustment allows negative or positive

    if (med.stock_qty + delta < 0) {
      res.status(400).json({ error: `Insufficient stock. Available: ${med.stock_qty}.` });
      return;
    }

    const unitPrice =
      b.unit_price !== undefined
        ? Number(b.unit_price)
        : b.tx_type === 'purchase'
          ? med.purchase_price
          : med.sale_price;
    const total = Number((unitPrice * qty).toFixed(2));
    const txCode = nextSeqCode('PHX', 'pharmacy_transactions', 'tx_code');

    db.exec('BEGIN');
    try {
      let invoiceId: number | null = null;
      if (b.tx_type === 'sale' && b.create_invoice) {
        const invNum = nextSeqCode('INV', 'invoices', 'invoice_number');
        const invInfo = db
          .prepare(
            `INSERT INTO invoices (invoice_number, patient_id, invoice_type, subtotal, discount, total_amount, paid_amount, balance_amount, payment_method, status, items_json, notes, invoice_date, created_by, created_at)
             VALUES (?, ?, 'pharmacy', ?, 0, ?, ?, 0, 'Cash', 'paid', ?, ?, ?, ?, ?)`
          )
          .run(
            invNum,
            b.patient_id ? Number(b.patient_id) : null,
            total,
            total,
            total,
            JSON.stringify([{ description: `${med.brand_name} x${qty}`, qty, price: unitPrice, total }]),
            b.notes || 'Pharmacy POS sale',
            todayIsoDate(),
            req.authUser!.username,
            nowIso()
          );
        invoiceId = Number(invInfo.lastInsertRowid);
        db.prepare(
          `INSERT INTO payments (invoice_id, amount, payment_type, payment_method, notes, payment_date, created_by, created_at)
           VALUES (?, ?, 'payment', 'Cash', 'Pharmacy sale', ?, ?, ?)`
        ).run(invoiceId, total, todayIsoDate(), req.authUser!.username, nowIso());
      }

      db.prepare('UPDATE medicines SET stock_qty = stock_qty + ? WHERE id = ?').run(delta, med.id);
      const info = db
        .prepare(
          `INSERT INTO pharmacy_transactions (tx_code, tx_type, medicine_id, patient_id, supplier_id, invoice_id, quantity, unit_price, unit_cost, total_amount, notes, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          txCode,
          b.tx_type,
          med.id,
          b.patient_id ? Number(b.patient_id) : null,
          b.supplier_id ? Number(b.supplier_id) : null,
          invoiceId,
          qty,
          unitPrice,
          med.purchase_price,
          total,
          String(b.notes || ''),
          req.authUser!.username,
          nowIso()
        );
      db.exec('COMMIT');
      logAudit(db, req.authUser!.id, req.authUser!.username, `PHARMACY_${b.tx_type.toUpperCase()}`, 'pharmacy', `${med.brand_name} qty:${delta}`, req.ip || '');
      res.status(201).json({ id: Number(info.lastInsertRowid), tx_code: txCode, new_stock: med.stock_qty + delta });
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  });

  // === LABORATORY ===
  app.get('/api/lab/tests', requireAuth, (_req: AuthedRequest, res: Response) => {
    const tests = getDb().prepare('SELECT * FROM lab_tests ORDER BY category ASC, test_name ASC').all();
    res.json({ tests });
  });

  app.post('/api/lab/tests', requireAuth, requirePermission('lab', 'settings'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, string | number | undefined>;
    if (!b.test_code || !b.test_name) {
      res.status(400).json({ error: 'Test code and name are required.' });
      return;
    }
    try {
      const info = getDb()
        .prepare(
          'INSERT INTO lab_tests (test_code, test_name, category, price, unit, reference_range, sample_type, turnaround_hours) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          String(b.test_code).trim().toUpperCase(),
          String(b.test_name).trim(),
          String(b.category || 'General'),
          Number(b.price || 0),
          String(b.unit || ''),
          String(b.reference_range || ''),
          String(b.sample_type || 'Blood'),
          Number(b.turnaround_hours || 24)
        );
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    } catch {
      res.status(400).json({ error: 'Test code already exists.' });
    }
  });

  app.get('/api/lab/orders', requireAuth, requirePermission('lab', 'consultations', 'patients_view'), (_req: AuthedRequest, res: Response) => {
    const orders = getDb()
      .prepare(
        `SELECT lo.*, lt.test_name, lt.test_code, lt.category, lt.sample_type,
                p.full_name as patient_name, p.patient_code, p.age_years, p.gender,
                d.full_name as doctor_name
         FROM lab_orders lo
         JOIN lab_tests lt ON lt.id = lo.test_id
         JOIN patients p ON p.id = lo.patient_id
         LEFT JOIN doctors d ON d.id = lo.doctor_id
         ORDER BY lo.id DESC LIMIT 200`
      )
      .all();
    res.json({ orders });
  });

  app.post('/api/lab/orders', requireAuth, requirePermission('lab', 'consultations'), (req: AuthedRequest, res: Response) => {
    const { patient_id, doctor_id, test_id, sample_id } = req.body as {
      patient_id?: number;
      doctor_id?: number | null;
      test_id?: number;
      sample_id?: string;
    };
    if (!patient_id || !test_id) {
      res.status(400).json({ error: 'Patient and lab test are required.' });
      return;
    }
    const db = getDb();
    const test = db.prepare('SELECT * FROM lab_tests WHERE id = ?').get(Number(test_id)) as
      | { id: number; price: number; unit: string; reference_range: string; test_name: string }
      | undefined;
    if (!test) {
      res.status(404).json({ error: 'Lab test not found.' });
      return;
    }
    const orderCode = nextSeqCode('LAB', 'lab_orders', 'order_code');
    const now = nowIso();
    const info = db
      .prepare(
        `INSERT INTO lab_orders (order_code, patient_id, doctor_id, test_id, sample_id, sample_status, unit, reference_range, status, price, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, 'ordered', ?, ?, ?)`
      )
      .run(
        orderCode,
        Number(patient_id),
        doctor_id ? Number(doctor_id) : null,
        test.id,
        (sample_id || `SMP-${Date.now().toString().slice(-5)}`).trim(),
        test.unit,
        test.reference_range,
        test.price,
        now,
        now
      );
    logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_LAB_ORDER', 'lab', `${orderCode} ${test.test_name}`, req.ip || '');
    res.status(201).json({ id: Number(info.lastInsertRowid), order_code: orderCode });
  });

  app.put('/api/lab/orders/:id', requireAuth, requirePermission('lab'), (req: AuthedRequest, res: Response) => {
    const b = req.body as {
      sample_status?: string;
      result_value?: string;
      is_abnormal?: boolean | number;
      remarks?: string;
      status?: string;
      approve?: boolean;
    };
    const db = getDb();
    const now = nowIso();
    const approvedBy = b.approve ? req.authUser!.full_name : null;
    const approvedAt = b.approve ? now : null;
    const finalStatus = b.approve ? 'approved' : b.status ?? null;
    db.prepare(
      `UPDATE lab_orders SET
        sample_status = COALESCE(?, sample_status),
        result_value = COALESCE(?, result_value),
        is_abnormal = COALESCE(?, is_abnormal),
        remarks = COALESCE(?, remarks),
        status = COALESCE(?, status),
        approved_by = COALESCE(?, approved_by),
        approved_at = COALESCE(?, approved_at),
        updated_at = ?
       WHERE id = ?`
    ).run(
      b.sample_status ?? null,
      b.result_value ?? null,
      b.is_abnormal !== undefined ? (b.is_abnormal ? 1 : 0) : null,
      b.remarks ?? null,
      finalStatus,
      approvedBy,
      approvedAt,
      now,
      Number(req.params.id)
    );
    logAudit(db, req.authUser!.id, req.authUser!.username, b.approve ? 'APPROVE_LAB_RESULT' : 'UPDATE_LAB_ORDER', 'lab', `Order #${req.params.id}`, req.ip || '');
    res.json({ ok: true });
  });

  // === BILLING, PAYMENTS, REFUNDS, EXPENSES & CASHBOOK ===
  app.get('/api/invoices', requireAuth, requirePermission('billing', 'reports'), (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const invoices = db
      .prepare(
        `SELECT i.*, p.full_name as patient_name, p.patient_code, d.full_name as doctor_name
         FROM invoices i
         LEFT JOIN patients p ON p.id = i.patient_id
         LEFT JOIN doctors d ON d.id = i.doctor_id
         ORDER BY i.id DESC LIMIT 200`
      )
      .all() as Array<{ id: number; items_json: string }>;
    res.json({
      invoices: invoices.map((inv) => ({
        ...inv,
        items: JSON.parse(inv.items_json || '[]'),
        payments: db.prepare('SELECT * FROM payments WHERE invoice_id = ? ORDER BY id DESC').all(inv.id),
      })),
    });
  });

  app.post('/api/invoices', requireAuth, requirePermission('billing'), (req: AuthedRequest, res: Response) => {
    const b = req.body as {
      patient_id?: number | null;
      doctor_id?: number | null;
      invoice_type?: string;
      discount?: number;
      paid_amount?: number;
      payment_method?: string;
      notes?: string;
      invoice_date?: string;
      items?: Array<{ description: string; qty: number; price: number }>;
    };
    const items = (b.items || []).filter((it) => it.description?.trim() && Number(it.price) >= 0);
    if (items.length === 0) {
      res.status(400).json({ error: 'At least one invoice line item is required.' });
      return;
    }
    const subtotal = items.reduce((sum, it) => sum + Number(it.qty || 1) * Number(it.price || 0), 0);
    const discount = Math.max(0, Number(b.discount || 0));
    const total = Math.max(0, subtotal - discount);
    const paid = Math.min(total, Math.max(0, Number(b.paid_amount || 0)));
    const balance = Math.max(0, total - paid);
    const status = balance <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
    const invNum = nextSeqCode('INV', 'invoices', 'invoice_number');
    const invDate = b.invoice_date || todayIsoDate();
    const db = getDb();

    db.exec('BEGIN');
    try {
      const info = db
        .prepare(
          `INSERT INTO invoices (invoice_number, patient_id, doctor_id, invoice_type, subtotal, discount, total_amount, paid_amount, balance_amount, payment_method, status, items_json, notes, invoice_date, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          invNum,
          b.patient_id ? Number(b.patient_id) : null,
          b.doctor_id ? Number(b.doctor_id) : null,
          b.invoice_type || 'consultation',
          subtotal,
          discount,
          total,
          paid,
          balance,
          b.payment_method || 'Cash',
          status,
          JSON.stringify(items.map((it) => ({ ...it, total: Number(it.qty || 1) * Number(it.price || 0) }))),
          String(b.notes || ''),
          invDate,
          req.authUser!.username,
          nowIso()
        );
      const invoiceId = Number(info.lastInsertRowid);
      if (paid > 0) {
        db.prepare(
          `INSERT INTO payments (invoice_id, amount, payment_type, payment_method, notes, payment_date, created_by, created_at)
           VALUES (?, ?, 'payment', ?, 'Initial invoice payment', ?, ?, ?)`
        ).run(invoiceId, paid, b.payment_method || 'Cash', invDate, req.authUser!.username, nowIso());
      }
      db.exec('COMMIT');
      logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_INVOICE', 'billing', `${invNum} PKR ${total}`, req.ip || '');
      res.status(201).json({ id: invoiceId, invoice_number: invNum, total_amount: total, balance_amount: balance });
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  });

  app.post('/api/invoices/:id/payment', requireAuth, requirePermission('billing'), (req: AuthedRequest, res: Response) => {
    const invoiceId = Number(req.params.id);
    const { amount, payment_type, payment_method, reference_no, notes } = req.body as {
      amount?: number;
      payment_type?: 'payment' | 'refund';
      payment_method?: string;
      reference_no?: string;
      notes?: string;
    };
    const amt = Math.abs(Number(amount || 0));
    if (amt <= 0) {
      res.status(400).json({ error: 'Amount must be greater than zero.' });
      return;
    }
    const db = getDb();
    const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId) as
      | { id: number; total_amount: number; paid_amount: number; balance_amount: number; invoice_number: string }
      | undefined;
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const type = payment_type === 'refund' ? 'refund' : 'payment';
    const newPaid = type === 'refund' ? Math.max(0, inv.paid_amount - amt) : Math.min(inv.total_amount, inv.paid_amount + amt);
    const newBal = Math.max(0, inv.total_amount - newPaid);
    const newStatus = type === 'refund' && newPaid === 0 ? 'refunded' : newBal <= 0 ? 'paid' : 'partial';

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO payments (invoice_id, amount, payment_type, payment_method, reference_no, notes, payment_date, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(invoiceId, amt, type, payment_method || 'Cash', reference_no || '', notes || '', todayIsoDate(), req.authUser!.username, nowIso());
      db.prepare('UPDATE invoices SET paid_amount = ?, balance_amount = ?, status = ? WHERE id = ?').run(newPaid, newBal, newStatus, invoiceId);
      db.exec('COMMIT');
      logAudit(db, req.authUser!.id, req.authUser!.username, type === 'refund' ? 'REFUND_PAYMENT' : 'RECEIVE_PAYMENT', 'billing', `${inv.invoice_number} PKR ${amt}`, req.ip || '');
      res.json({ ok: true, paid_amount: newPaid, balance_amount: newBal, status: newStatus });
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  });

  app.get('/api/expenses', requireAuth, requirePermission('billing', 'reports'), (_req: AuthedRequest, res: Response) => {
    const expenses = getDb().prepare('SELECT * FROM expenses ORDER BY expense_date DESC, id DESC LIMIT 200').all();
    res.json({ expenses });
  });

  app.post('/api/expenses', requireAuth, requirePermission('billing'), (req: AuthedRequest, res: Response) => {
    const { expense_date, category, title, amount, payment_method, notes } = req.body as Record<string, string | number>;
    if (!title || !Number(amount)) {
      res.status(400).json({ error: 'Title and valid amount are required.' });
      return;
    }
    const db = getDb();
    const info = db
      .prepare('INSERT INTO expenses (expense_date, category, title, amount, payment_method, notes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(String(expense_date || todayIsoDate()), String(category || 'Operations'), String(title).trim(), Number(amount), String(payment_method || 'Cash'), String(notes || ''), req.authUser!.username, nowIso());
    logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_EXPENSE', 'billing', `${title} PKR ${amount}`, req.ip || '');
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  });

  app.get('/api/finance/summary', requireAuth, requirePermission('billing', 'reports'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const month = String(req.query.month || todayIsoDate().slice(0, 7));
    const scalar = (sql: string, ...p: string[]) => Number((db.prepare(sql).get(...p) as { v: number | null })?.v ?? 0);
    const totalIncome = scalar("SELECT COALESCE(SUM(amount), 0) as v FROM payments WHERE substr(payment_date,1,7) = ? AND payment_type = 'payment'", month);
    const totalRefunds = scalar("SELECT COALESCE(SUM(amount), 0) as v FROM payments WHERE substr(payment_date,1,7) = ? AND payment_type = 'refund'", month);
    const totalExpenses = scalar('SELECT COALESCE(SUM(amount), 0) as v FROM expenses WHERE substr(expense_date,1,7) = ?', month);
    const totalPayroll = scalar("SELECT COALESCE(SUM(net_salary), 0) as v FROM payroll WHERE pay_month = ? AND status = 'paid'", month);
    const doctorCommissions = db
      .prepare(
        `SELECT d.id, d.full_name, d.commission_percent,
                COALESCE(SUM(i.total_amount), 0) as gross_revenue,
                COALESCE(SUM(i.total_amount), 0) * d.commission_percent / 100.0 as commission_due
         FROM doctors d
         LEFT JOIN invoices i ON i.doctor_id = d.id AND substr(i.invoice_date,1,7) = ? AND i.invoice_type = 'consultation'
         GROUP BY d.id
         ORDER BY gross_revenue DESC`
      )
      .all(month);
    const todayCash = scalar("SELECT COALESCE(SUM(amount), 0) as v FROM payments WHERE payment_date = ? AND payment_type = 'payment'", todayIsoDate());
    const todayExpense = scalar('SELECT COALESCE(SUM(amount), 0) as v FROM expenses WHERE expense_date = ?', todayIsoDate());
    res.json({
      month,
      totalIncome,
      totalRefunds,
      totalExpenses,
      totalPayroll,
      netProfit: totalIncome - totalRefunds - totalExpenses - totalPayroll,
      todayCash,
      todayExpense,
      todayNet: todayCash - todayExpense,
      doctorCommissions,
    });
  });

  // === HR & STAFF ===
  app.get('/api/staff', requireAuth, requirePermission('hr'), (_req: AuthedRequest, res: Response) => {
    const staff = getDb()
      .prepare(
        `SELECT s.*, dp.name as department_name
         FROM staff s
         LEFT JOIN departments dp ON dp.id = s.department_id
         ORDER BY s.id DESC`
      )
      .all();
    res.json({ staff });
  });

  app.post('/api/staff', requireAuth, requirePermission('hr'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, string | number | undefined>;
    if (!b.full_name || !b.designation) {
      res.status(400).json({ error: 'Staff name and designation are required.' });
      return;
    }
    const db = getDb();
    const code = nextSeqCode('EMP', 'staff', 'employee_code');
    const info = db
      .prepare(
        `INSERT INTO staff (employee_code, full_name, designation, department_id, phone, cnic, monthly_salary, duty_shift, join_date, address, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
      )
      .run(
        code,
        String(b.full_name).trim(),
        String(b.designation).trim(),
        b.department_id ? Number(b.department_id) : null,
        String(b.phone || '').trim(),
        String(b.cnic || '').trim(),
        Number(b.monthly_salary || 0),
        String(b.duty_shift || 'Morning'),
        String(b.join_date || todayIsoDate()),
        String(b.address || '').trim(),
        nowIso()
      );
    logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_STAFF', 'hr', `${code} ${b.full_name}`, req.ip || '');
    res.status(201).json({ id: Number(info.lastInsertRowid), employee_code: code });
  });

  app.get('/api/attendance', requireAuth, requirePermission('hr'), (req: AuthedRequest, res: Response) => {
    const date = String(req.query.date || todayIsoDate());
    const rows = getDb()
      .prepare('SELECT * FROM attendance WHERE attendance_date = ? ORDER BY entity_type, person_name ASC')
      .all(date);
    res.json({ date, attendance: rows });
  });

  app.post('/api/attendance', requireAuth, requirePermission('hr'), (req: AuthedRequest, res: Response) => {
    const { entity_type, entity_id, person_name, attendance_date, status, check_in, check_out, notes } = req.body as {
      entity_type?: string;
      entity_id?: number;
      person_name?: string;
      attendance_date?: string;
      status?: string;
      check_in?: string;
      check_out?: string;
      notes?: string;
    };
    if (!entity_id || !person_name) {
      res.status(400).json({ error: 'Person selection is required.' });
      return;
    }
    const db = getDb();
    db.prepare(
      `INSERT INTO attendance (entity_type, entity_id, person_name, attendance_date, status, check_in, check_out, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(entity_type, entity_id, attendance_date) DO UPDATE SET
         status = excluded.status, check_in = excluded.check_in, check_out = excluded.check_out, notes = excluded.notes`
    ).run(
      entity_type || 'staff',
      Number(entity_id),
      person_name,
      attendance_date || todayIsoDate(),
      status || 'present',
      check_in || '',
      check_out || '',
      notes || ''
    );
    res.json({ ok: true });
  });

  app.get('/api/leaves', requireAuth, requirePermission('hr'), (_req: AuthedRequest, res: Response) => {
    const leaves = getDb()
      .prepare(
        `SELECT l.*, s.full_name as staff_name, s.designation
         FROM leaves l
         JOIN staff s ON s.id = l.staff_id
         ORDER BY l.id DESC LIMIT 100`
      )
      .all();
    res.json({ leaves });
  });

  app.post('/api/leaves', requireAuth, requirePermission('hr'), (req: AuthedRequest, res: Response) => {
    const { staff_id, leave_type, start_date, end_date, reason } = req.body as Record<string, string | number>;
    if (!staff_id || !start_date || !end_date) {
      res.status(400).json({ error: 'Staff member, start date, and end date are required.' });
      return;
    }
    const info = getDb()
      .prepare('INSERT INTO leaves (staff_id, leave_type, start_date, end_date, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(Number(staff_id), String(leave_type || 'Casual'), String(start_date), String(end_date), String(reason || ''), 'pending', nowIso());
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  });

  app.put('/api/leaves/:id', requireAuth, requirePermission('hr'), (req: AuthedRequest, res: Response) => {
    const { status } = req.body as { status?: string };
    getDb().prepare('UPDATE leaves SET status = ? WHERE id = ?').run(status || 'approved', Number(req.params.id));
    res.json({ ok: true });
  });

  app.get('/api/payroll', requireAuth, requirePermission('hr', 'billing'), (_req: AuthedRequest, res: Response) => {
    const payroll = getDb()
      .prepare(
        `SELECT pr.*, s.full_name as staff_name, s.designation, s.employee_code
         FROM payroll pr
         JOIN staff s ON s.id = pr.staff_id
         ORDER BY pr.pay_month DESC, pr.id DESC LIMIT 200`
      )
      .all();
    res.json({ payroll });
  });

  app.post('/api/payroll', requireAuth, requirePermission('hr'), (req: AuthedRequest, res: Response) => {
    const { staff_id, pay_month, basic_salary, bonus, advance_deduction, other_deduction, status } = req.body as Record<string, string | number>;
    if (!staff_id || !pay_month) {
      res.status(400).json({ error: 'Staff member and pay month are required.' });
      return;
    }
    const basic = Number(basic_salary || 0);
    const bns = Number(bonus || 0);
    const adv = Number(advance_deduction || 0);
    const oth = Number(other_deduction || 0);
    const net = Math.max(0, basic + bns - adv - oth);
    const paidDate = status === 'paid' ? todayIsoDate() : '';
    const info = getDb()
      .prepare(
        `INSERT INTO payroll (staff_id, pay_month, basic_salary, bonus, advance_deduction, other_deduction, net_salary, status, paid_date, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(Number(staff_id), String(pay_month), basic, bns, adv, oth, net, String(status || 'pending'), paidDate, nowIso());
    res.status(201).json({ id: Number(info.lastInsertRowid), net_salary: net });
  });

  // === REPORTS, CSV & EXCEL EXPORT ===
  app.get('/api/reports/:type', requireAuth, requirePermission('reports', 'billing'), (req: AuthedRequest, res: Response) => {
    const type = String(req.params.type);
    const from = String(req.query.from || todayIsoDate().slice(0, 7) + '-01');
    const to = String(req.query.to || todayIsoDate());
    const db = getDb();

    let rows: Record<string, unknown>[] = [];
    if (type === 'patients') {
      rows = db.prepare('SELECT patient_code, full_name, guardian_name, gender, age_years, phone, blood_group, patient_type, registration_date FROM patients WHERE registration_date BETWEEN ? AND ? ORDER BY registration_date DESC').all(from, to) as Record<string, unknown>[];
    } else if (type === 'tokens') {
      rows = db.prepare(`SELECT t.token_date, t.token_number, t.patient_name, d.full_name as doctor_name, dp.name as department, t.token_type, t.status, t.recall_count FROM tokens t JOIN doctors d ON d.id = t.doctor_id LEFT JOIN departments dp ON dp.id = t.department_id WHERE t.token_date BETWEEN ? AND ? ORDER BY t.token_date DESC, t.token_seq ASC`).all(from, to) as Record<string, unknown>[];
    } else if (type === 'consultations') {
      rows = db.prepare(`SELECT c.visit_date, p.patient_code, p.full_name as patient_name, d.full_name as doctor_name, c.blood_pressure, c.temperature_f, c.pulse_bpm, c.respiratory_rate, c.spo2_percent, c.bmi, c.diagnosis, c.follow_up_date FROM consultations c JOIN patients p ON p.id = c.patient_id JOIN doctors d ON d.id = c.doctor_id WHERE c.visit_date BETWEEN ? AND ? ORDER BY c.visit_date DESC`).all(from, to) as Record<string, unknown>[];
    } else if (type === 'prescriptions') {
      rows = db.prepare(`SELECT pr.rx_code, substr(pr.created_at,1,10) as rx_date, p.full_name as patient_name, d.full_name as doctor_name, pr.diagnosis, (SELECT GROUP_CONCAT(medicine_name, ', ') FROM prescription_items WHERE prescription_id = pr.id) as medicines, pr.follow_up_date FROM prescriptions pr JOIN patients p ON p.id = pr.patient_id JOIN doctors d ON d.id = pr.doctor_id WHERE substr(pr.created_at,1,10) BETWEEN ? AND ? ORDER BY pr.id DESC`).all(from, to) as Record<string, unknown>[];
    } else if (type === 'revenue') {
      rows = db.prepare(`SELECT i.invoice_date, i.invoice_number, i.invoice_type, p.full_name as patient_name, i.subtotal, i.discount, i.total_amount, i.paid_amount, i.balance_amount, i.payment_method, i.status FROM invoices i LEFT JOIN patients p ON p.id = i.patient_id WHERE i.invoice_date BETWEEN ? AND ? ORDER BY i.invoice_date DESC`).all(from, to) as Record<string, unknown>[];
    } else if (type === 'daily_income') {
      rows = db.prepare(`SELECT payment_date as date, payment_method, SUM(CASE WHEN payment_type='payment' THEN amount ELSE 0 END) as collected, SUM(CASE WHEN payment_type='refund' THEN amount ELSE 0 END) as refunded, SUM(CASE WHEN payment_type='payment' THEN amount ELSE -amount END) as net_income FROM payments WHERE payment_date BETWEEN ? AND ? GROUP BY payment_date, payment_method ORDER BY payment_date DESC`).all(from, to) as Record<string, unknown>[];
    } else if (type === 'profit_loss') {
      const income = Number((db.prepare("SELECT COALESCE(SUM(amount),0) as v FROM payments WHERE payment_date BETWEEN ? AND ? AND payment_type = 'payment'").get(from, to) as { v: number }).v);
      const refunds = Number((db.prepare("SELECT COALESCE(SUM(amount),0) as v FROM payments WHERE payment_date BETWEEN ? AND ? AND payment_type = 'refund'").get(from, to) as { v: number }).v);
      const expenses = Number((db.prepare('SELECT COALESCE(SUM(amount),0) as v FROM expenses WHERE expense_date BETWEEN ? AND ?').get(from, to) as { v: number }).v);
      const payroll = Number((db.prepare("SELECT COALESCE(SUM(net_salary),0) as v FROM payroll WHERE paid_date BETWEEN ? AND ? AND status = 'paid'").get(from, to) as { v: number }).v);
      rows = [
        { line_item: 'Gross Payments Collected', amount_pkr: income },
        { line_item: 'Less: Refunds Issued', amount_pkr: -refunds },
        { line_item: 'Less: Clinic Operating Expenses', amount_pkr: -expenses },
        { line_item: 'Less: Staff Payroll Paid', amount_pkr: -payroll },
        { line_item: 'Net Profit / (Loss)', amount_pkr: income - refunds - expenses - payroll },
      ];
    } else if (type === 'expenses') {
      rows = db.prepare('SELECT expense_date, category, title, amount, payment_method, notes FROM expenses WHERE expense_date BETWEEN ? AND ? ORDER BY expense_date DESC').all(from, to) as Record<string, unknown>[];
    } else if (type === 'outstanding') {
      rows = db.prepare(`SELECT i.invoice_date, i.invoice_number, p.full_name as patient_name, p.phone, i.total_amount, i.paid_amount, i.balance_amount, i.status FROM invoices i LEFT JOIN patients p ON p.id = i.patient_id WHERE i.balance_amount > 0 ORDER BY i.balance_amount DESC`).all() as Record<string, unknown>[];
    } else if (type === 'pharmacy') {
      rows = db.prepare(`SELECT m.sku, m.brand_name, m.generic_name, m.manufacturer, m.batch_number, m.expiry_date, m.stock_qty, m.purchase_price, m.sale_price, (m.stock_qty * m.purchase_price) as stock_value FROM medicines m ORDER BY m.brand_name ASC`).all() as Record<string, unknown>[];
    } else if (type === 'pharmacy_sales') {
      rows = db.prepare(`SELECT pt.tx_code, substr(pt.created_at,1,10) as sale_date, m.brand_name, p.full_name as patient_name, pt.tx_type, pt.quantity, pt.unit_price, pt.total_amount FROM pharmacy_transactions pt JOIN medicines m ON m.id = pt.medicine_id LEFT JOIN patients p ON p.id = pt.patient_id WHERE substr(pt.created_at,1,10) BETWEEN ? AND ? ORDER BY pt.id DESC`).all(from, to) as Record<string, unknown>[];
    } else if (type === 'medicine_expiry') {
      rows = db.prepare(`SELECT sku, brand_name, generic_name, batch_number, expiry_date, stock_qty, (stock_qty * purchase_price) as cost_at_risk FROM medicines WHERE expiry_date != '' ORDER BY expiry_date ASC`).all() as Record<string, unknown>[];
    } else if (type === 'lab') {
      rows = db.prepare(`SELECT lo.order_code, substr(lo.created_at,1,10) as order_date, p.full_name as patient_name, lt.test_name, lo.sample_status, lo.result_value, lo.is_abnormal, lo.status, lo.price FROM lab_orders lo JOIN patients p ON p.id = lo.patient_id JOIN lab_tests lt ON lt.id = lo.test_id WHERE substr(lo.created_at,1,10) BETWEEN ? AND ? ORDER BY lo.id DESC`).all(from, to) as Record<string, unknown>[];
    } else if (type === 'doctors') {
      rows = db.prepare(`SELECT d.code, d.full_name, d.pmdc_number, d.specialization, d.consultation_fee, d.commission_percent, (SELECT COUNT(*) FROM tokens t WHERE t.doctor_id = d.id AND t.token_date BETWEEN ? AND ?) as total_tokens, (SELECT COALESCE(SUM(i.total_amount),0) FROM invoices i WHERE i.doctor_id = d.id AND i.invoice_date BETWEEN ? AND ?) as total_revenue FROM doctors d ORDER BY total_revenue DESC`).all(from, to, from, to) as Record<string, unknown>[];
    } else if (type === 'appointments') {
      rows = db.prepare(`SELECT a.appointment_code, a.appointment_date, a.appointment_time, p.full_name as patient_name, d.full_name as doctor_name, a.visit_type, a.status FROM appointments a JOIN patients p ON p.id = a.patient_id JOIN doctors d ON d.id = a.doctor_id WHERE a.appointment_date BETWEEN ? AND ? ORDER BY a.appointment_date DESC`).all(from, to) as Record<string, unknown>[];
    } else if (type === 'staff') {
      rows = db.prepare(`SELECT employee_code, full_name, designation, phone, duty_shift, monthly_salary, join_date, status FROM staff ORDER BY full_name ASC`).all() as Record<string, unknown>[];
    } else {
      res.status(400).json({ error: 'Unknown report type.' });
      return;
    }

    const safeCell = (v: unknown): string => {
      const s = String(v ?? '');
      // Guard against spreadsheet formula injection
      return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    };

    if (req.query.format === 'csv') {
      const headers = rows.length > 0 ? Object.keys(rows[0]) : ['no_data'];
      const esc = (v: unknown) => `"${safeCell(v).replaceAll('"', '""')}"`;
      const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="paksoft-report-${type}-${from}-to-${to}.csv"`);
      res.send(csv);
      return;
    }

    if (req.query.format === 'excel' || req.query.format === 'xls') {
      const xmlEsc = (v: unknown) =>
        safeCell(v)
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;')
          .replaceAll('"', '&quot;')
          .replaceAll("'", '&apos;');
      const headers = rows.length > 0 ? Object.keys(rows[0]) : ['no_data'];
      const headerXml = headers.map((h) => `<Cell><Data ss:Type="String">${xmlEsc(h.replaceAll('_', ' ').toUpperCase())}</Data></Cell>`).join('');
      const rowsXml = rows
        .map((r) => {
          const cells = headers
            .map((h) => {
              const val = r[h];
              const isNum = typeof val === 'number' && Number.isFinite(val);
              return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${xmlEsc(val)}</Data></Cell>`;
            })
            .join('');
          return `<Row>${cells}</Row>`;
        })
        .join('');
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="${xmlEsc(type.slice(0, 30))}">
    <Table>
      <Row>${headerXml}</Row>
      ${rowsXml}
    </Table>
  </Worksheet>
</Workbook>`;
      res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="paksoft-report-${type}-${from}-to-${to}.xls"`);
      res.send(xml);
      return;
    }

    res.json({ type, from, to, rows });
  });
}
