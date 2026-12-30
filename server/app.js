import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import * as XLSX from 'xlsx';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { all, get, run, transaction } from './db.js';

const app = express();
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be configured with at least 32 characters.');
app.use(cors({ origin: false }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
const router = express.Router();
const execFileAsync = promisify(execFile);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const id = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const json = (res, data, status = 200) => res.status(status).json(data);
const roles = {
  admin: ['admin', 'owner'],
  staff: ['admin', 'owner', 'staff', 'ttk', 'pharmacist', 'cashier'],
  inventory: ['admin', 'owner', 'staff', 'ttk'],
  purchasing: ['admin', 'owner', 'staff'],
  supplierAdmin: ['admin', 'owner', 'staff'],
  cash: ['admin', 'owner', 'staff', 'cashier'],
  pharmacist: ['admin', 'owner', 'pharmacist'],
};
const supportedRoles = ['customer', 'staff', 'admin', 'ttk', 'pharmacist', 'cashier', 'owner'];
export const authMiddleware = (req, res, next) => {
  const token = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null;
  if (!token) return json(res, { success: false, message: 'Autentikasi diperlukan.' }, 401);
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { return json(res, { success: false, message: 'Sesi login tidak valid.' }, 401); }
};
export const optionalAuthMiddleware = (req, res, next) => {
  const token = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null;
  if (token) { try { req.user = jwt.verify(token, JWT_SECRET); } catch {} }
  next();
};
export const requireRole = (...allowed) => (req, res, next) => {
  if (!req.user) return json(res, { success: false, message: 'Autentikasi diperlukan.' }, 401);
  const permitted = allowed.flatMap((role) => roles[role] || [role]);
  if (!permitted.includes(req.user.role)) return json(res, { success: false, message: 'Akses ditolak.' }, 403);
  next();
};
const staff = [authMiddleware, requireRole('staff')];
const pharmacist = [authMiddleware, requireRole('pharmacist')];
const staffOrCustomer = (req, res, ownerId) => req.user && (roles.staff.includes(req.user.role) || String(req.user.id) === String(ownerId));
const userView = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone || '', role: u.role, avatarUrl: u.avatar_url || '', registeredAt: u.created_at });
const orderView = async (o) => ({ id: o.id, invoiceNumber: o.invoice_number, customerId: o.customer_id, customerName: o.customer_name, customerPhone: o.customer_phone, customerEmail: o.customer_email, subtotal: o.subtotal, deliveryFee: o.delivery_fee, discount: o.discount, grandTotal: o.grand_total, paymentMethod: o.payment_method, paymentStatus: o.payment_status, paymentProofUrl: o.payment_proof_url, prescriptionUrl: o.prescription_url, paidAt: o.paid_at, deliveryMethod: o.delivery_method, shippingAddress: o.shipping_address, courierNotes: o.courier_notes, orderStatus: o.order_status, staffVerifierName: o.staff_verifier_name, createdAt: o.created_at, updatedAt: o.updated_at, completedAt: o.completed_at, items: await all('SELECT medicine_id AS medicineId, medicine_name AS medicineName, dosage_form AS dosageForm, strength, quantity, unit, unit_price AS unitPrice, total_price AS totalPrice, requires_prescription AS requiresPrescription, instructions FROM order_items WHERE order_id = ?', o.id) });
const medicineView = (m) => ({ id: m.id, name: m.name, genericName: m.generic_name || '', category: m.category || 'Obat Umum', dosageForm: m.dosage_form || 'tablet', strength: m.strength || '', unit: m.unit || 'strip', sellingPrice: m.price, purchasePrice: Math.round(m.price * .8), totalStock: m.stock, minStock: m.min_stock, medicineClass: m.requires_prescription ? 'Keras / Resep' : 'Bebas', requiresPrescription: !!m.requires_prescription, manufacturer: m.manufacturer || '', description: m.description || '', usageInstructions: m.requires_prescription ? 'Sesuai resep dokter' : 'Diminum sesudah makan', imageUrl: m.image_url || '/vitaria.jpg', barcode: m.barcode || '' });

router.get('/health', async (req, res) => { try { await get('SELECT 1 AS ok'); return res.json({ status: 'ok', service: 'Apotek Vitaria Production API', database: 'Supabase PostgreSQL', timestamp: new Date().toISOString() }); } catch (error) { return res.status(503).json({ status: 'error', database: 'Supabase PostgreSQL', message: error.message }); } });
router.post('/auth/register', async (req, res) => {
  try {
    const { name, email, phone = '', password } = req.body;
    if (!name?.trim() || !email?.includes('@') || !password || password.length < 6) return json(res, { success: false, message: 'Nama, email valid, dan kata sandi minimal 6 karakter wajib diisi.' }, 400);
    const cleanEmail = email.trim().toLowerCase();
    if (await get('SELECT id FROM users WHERE email = ?', cleanEmail)) return json(res, { success: false, message: 'Alamat email ini sudah terdaftar.' }, 409);
    const userId = id('usr');
    await run('INSERT INTO users (id,name,email,phone,password_hash,role,avatar_url) VALUES (?,?,?,?,?,?,?)', userId, name.trim(), cleanEmail, phone.trim(), bcrypt.hashSync(password, 10), 'customer', '');
    const user = await get('SELECT * FROM users WHERE id = ?', userId);
    return json(res, { success: true, message: 'Pendaftaran akun berhasil.', token: jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' }), user: userView(user) }, 201);
  } catch (e) { return json(res, { success: false, error: e.message }, 500); }
});
router.post('/auth/login', async (req, res) => {
  try {
    const user = await get('SELECT * FROM users WHERE email = ?', String(req.body.email || '').trim().toLowerCase());
    if (!user || !user.password_hash || !bcrypt.compareSync(req.body.password || '', user.password_hash)) return json(res, { success: false, message: 'Email atau kata sandi salah.' }, 401);
    return res.json({ success: true, message: 'Login berhasil.', token: jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' }), user: userView(user) });
  } catch (e) { return json(res, { success: false, error: e.message }, 500); }
});
router.get('/auth/me', authMiddleware, async (req, res) => { const user = await get('SELECT * FROM users WHERE id=?', req.user.id); return user ? res.json({ success: true, user: userView(user) }) : json(res, { success: false }, 404); });

router.get('/orders', optionalAuthMiddleware, async (req, res) => {
  if (!req.user) return json(res, { success: false, message: 'Autentikasi diperlukan.' }, 401);
  const where = [], params = [];
  if (!roles.staff.includes(req.user.role)) { where.push('customer_id=?'); params.push(req.user.id); }
  else if (req.query.customerId) { where.push('customer_id=?'); params.push(req.query.customerId); }
  if (req.query.status && req.query.status !== 'all') { where.push('order_status=?'); params.push(req.query.status); }
  if (req.query.paymentStatus && req.query.paymentStatus !== 'all') { where.push('payment_status=?'); params.push(req.query.paymentStatus); }
  if (req.query.search) { where.push('(invoice_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)'); params.push(...Array(3).fill(`%${req.query.search}%`)); }
   const orders = await Promise.all(((await all(`SELECT * FROM orders ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC`, ...params))).map(orderView));
  return res.json({ success: true, count: orders.length, data: orders });
});
router.post('/orders/checkout', authMiddleware, async (req, res) => {
  try {
    const body = req.body, items = body.items;
    if (!Array.isArray(items) || !items.length) return json(res, { success: false, message: 'Keranjang belanja kosong' }, 400);
    if (body.customerId && String(body.customerId) !== String(req.user.id)) return json(res, { success: false, message: 'Tidak diizinkan membuat pesanan untuk pengguna lain.' }, 403);
    if (!['delivery','pickup'].includes(body.deliveryMethod || 'delivery')) return json(res,{success:false,message:'Metode pengiriman tidak valid.'},400);
    if (!['qris','bank_transfer','cash_on_delivery','cash_in_store'].includes(body.paymentMethod || 'qris')) return json(res,{success:false,message:'Metode pembayaran tidak valid.'},400);
    const isSafeImage = (value) => !value || (typeof value === 'string' && value.length <= 8_000_000 && (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value) || /^https:\/\//i.test(value)));
    if (!isSafeImage(body.prescriptionUrl) || !isSafeImage(body.paymentProofUrl)) return json(res,{success:false,message:'Lampiran harus berupa gambar PNG, JPEG, atau WebP yang valid.'},400);
    const customer = await get('SELECT * FROM users WHERE id=?', req.user.id);
    if (!customer) return json(res,{success:false,message:'Akun tidak ditemukan.'},401);
    const deliveryMethod = body.deliveryMethod || 'delivery';
    const lines = await Promise.all(items.map(async (item) => {
      const med = await get('SELECT * FROM medicines WHERE id=?', item.medicineId);
      const qty = Number(item.quantity);
      if (!med || !Number.isSafeInteger(qty) || qty < 1) throw new Error('Obat atau jumlah pesanan tidak valid.');
      if (med.stock < qty) throw new Error(`Stok ${med.name} tidak mencukupi.`);
      return { med, qty };
    }));
    if (lines.some(({ med }) => med.requires_prescription) && !body.prescriptionUrl) return json(res, { success: false, message: 'Pesanan obat resep wajib menyertakan resep.' }, 400);
    const subtotal = lines.reduce((sum, x) => sum + x.med.price * x.qty, 0), deliveryFee = deliveryMethod === 'delivery' ? 10000 : 0;
    const orderId = id('ord'), invoice = `INV-VIT/${new Date().toISOString().slice(0,10).replaceAll('-','')}/${Math.random().toString(36).slice(2,8).toUpperCase()}`;
    const paymentMethod = body.paymentMethod || 'qris', stamp = new Date().toISOString();
    const order = await transaction(async () => {
      await run(`INSERT INTO orders (id,invoice_number,customer_id,customer_name,customer_phone,customer_email,subtotal,delivery_fee,discount,grand_total,payment_method,payment_status,payment_proof_url,prescription_url,delivery_method,shipping_address,courier_notes,order_status,staff_verifier_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, orderId, invoice, customer?.id || null, customer?.name || String(body.customerName || 'Pelanggan').slice(0,150), customer?.phone || String(body.customerPhone || '').slice(0,40), customer?.email || null, subtotal, deliveryFee, 0, subtotal + deliveryFee, paymentMethod, paymentMethod === 'qris' || body.paymentProofUrl ? 'verifying' : 'pending', body.paymentProofUrl || '', body.prescriptionUrl || '', deliveryMethod, body.shippingAddress || '', body.courierNotes || '', lines.some(({med}) => med.requires_prescription) ? 'pending_prescription' : 'processing', '');
      for (const {med, qty} of lines) {
        await run('UPDATE medicines SET stock=stock-?,updated_at=datetime(\'now\') WHERE id=? AND stock>=?', qty, med.id, qty);
        if ((await run('SELECT 1')).rowCount !== 1) throw new Error(`Stok ${med.name} tidak mencukupi.`);
        await run('INSERT INTO order_items (id,order_id,medicine_id,medicine_name,dosage_form,strength,quantity,unit,unit_price,total_price,requires_prescription,instructions) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', id('oi'), orderId, med.id, med.name, med.dosage_form, med.strength, qty, med.unit, med.price, med.price * qty, med.requires_prescription, '');
      }
      if (body.prescriptionUrl && lines.some(({med})=>med.requires_prescription)) {
        await run('INSERT INTO prescriptions (id,order_id,customer_id,image_url,status) VALUES (?,?,?,?,?)',id('rx'),orderId,customer.id,body.prescriptionUrl,'pending');
      }
      return orderView(await get('SELECT * FROM orders WHERE id=?', orderId));
    });
    return json(res, { success: true, data: order }, 201);
  } catch (e) { return json(res, { success: false, error: e.message }, e.message.includes('Stok') || e.message.includes('valid') ? 400 : 500); }
});
router.post('/orders/:id/verify-prescription', ...pharmacist, async (req, res) => {
  const accepted = Boolean(req.body.isAccepted), status = accepted ? 'processing' : 'prescription_rejected';
  const result = await run("UPDATE orders SET order_status=?,courier_notes=CASE WHEN ? THEN courier_notes ELSE COALESCE(courier_notes,'') || ? END,staff_verifier_name=?,updated_at=datetime('now') WHERE id=? AND order_status='pending_prescription'", status, accepted ? 1 : 0, ` [Penolakan Resep: ${String(req.body.reason || '').slice(0,300)}]`, String(req.user.name || '').slice(0,150), req.params.id);
  if(!result.rowCount)return json(res,{success:false,message:'Pesanan tidak ditemukan atau resepnya sudah ditinjau.'},404);
  if(await get('SELECT id FROM prescriptions WHERE order_id=?',req.params.id)) await run("UPDATE prescriptions SET status=?,notes=?,reviewed_by=?,reviewed_at=datetime('now') WHERE order_id=? AND status='pending'",accepted?'approved':'rejected',String(req.body.reason||'').slice(0,1000),req.user.id,req.params.id);
  await audit(req,`order.prescription.${accepted?'approved':'rejected'}`,'order',req.params.id,{reason:String(req.body.reason||'').slice(0,300)});
  return json(res, { success: true, data: orderView(await get('SELECT * FROM orders WHERE id=?', req.params.id)) });
});
router.patch('/orders/:id/status', ...staff, async (req, res) => {
  const status = String(req.body.orderStatus || ''); if (!['processing','shipped','ready_for_pickup','completed','cancelled','pending_prescription','prescription_rejected'].includes(status)) return json(res, { success: false, message: 'Status tidak valid.' }, 400);
  const result = await run("UPDATE orders SET order_status=?,staff_verifier_name=?,updated_at=datetime('now'),completed_at=CASE WHEN ?='completed' THEN datetime('now') ELSE completed_at END WHERE id=? AND order_status NOT IN ('completed','cancelled','prescription_rejected','pending_prescription') AND (?!='completed' OR payment_status='paid')", status, String(req.user.name || '').slice(0,150), status, req.params.id, status);
  if(!result.rowCount)return json(res,{success:false,message:'Pesanan tidak ditemukan atau transisi status tidak diizinkan.'},409);
  await audit(req,'order.status.update','order',req.params.id,{status});
  return json(res, { success: true, data: orderView(await get('SELECT * FROM orders WHERE id=?', req.params.id)) });
});
router.post('/orders/:id/verify-payment', ...staff, async (req, res) => {
  const accepted = req.body.isAccepted === true, result = await run("UPDATE orders SET payment_status=?,paid_at=CASE WHEN ? THEN datetime('now') ELSE paid_at END,order_status=CASE WHEN ? AND order_status='pending' THEN 'processing' ELSE order_status END,courier_notes=CASE WHEN ? THEN courier_notes ELSE COALESCE(courier_notes,'') || ? END,updated_at=datetime('now') WHERE id=? AND payment_status IN ('pending','verifying')", accepted ? 'paid' : 'failed', accepted ? 1 : 0, accepted ? 1 : 0, accepted ? 1 : 0, ` [Alasan Penolakan: ${String(req.body.reason || '').slice(0,300)}]`, req.params.id);
  if(!result.rowCount)return json(res,{success:false,message:'Pesanan tidak ditemukan atau pembayaran sudah diverifikasi.'},404);
  await audit(req,`order.payment.${accepted?'approved':'rejected'}`,'order',req.params.id,{reason:String(req.body.reason||'').slice(0,300)});
  return json(res, { success: true, data: orderView(await get('SELECT * FROM orders WHERE id=?', req.params.id)) });
});

router.get('/reports/sales-summary', ...staff, async (req, res) => {
  const sums = await get("SELECT COALESCE(SUM(grand_total),0) totalRevenue,COUNT(*) totalTransactions FROM orders WHERE payment_status='paid'");
  const pendingVerifications = (await get("SELECT COUNT(*) n FROM orders WHERE payment_status='verifying'")).n;
  const topSellingDrugs = await all("SELECT medicine_name name,SUM(quantity) totalQty,SUM(total_price) totalSales FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.payment_status='paid' GROUP BY medicine_name ORDER BY totalQty DESC LIMIT 5");
  return res.json({ success: true, data: { ...sums, pendingVerifications, averageOrderValue: sums.totalTransactions ? Math.round(sums.totalRevenue / sums.totalTransactions) : 0, topSellingDrugs } });
});
const exportXlsx = (res, rows, sheet, filename) => { const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Status: 'Belum ada data' }]); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, sheet); res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); res.setHeader('Content-Disposition',`attachment; filename="${filename}_${new Date().toISOString().slice(0,10)}.xlsx"`); res.send(XLSX.write(wb,{bookType:'xlsx',type:'buffer'})); };
router.post('/pos/sales', authMiddleware, requireRole('staff'), async (req,res) => {
  try {
    const body=req.body,items=body.items;
    if(!Array.isArray(items)||!items.length) return json(res,{success:false,message:'Tambahkan setidaknya satu obat.'},400);
    const paymentMethod=String(body.paymentMethod||'cash');
    if(!['cash','card','qris','bank_transfer'].includes(paymentMethod))return json(res,{success:false,message:'Metode pembayaran tidak valid.'},400);
    const lines=await Promise.all(items.map(async item=>{const med=await get('SELECT * FROM medicines WHERE id=?',item.medicineId),quantity=Number(item.quantity);if(!med||!Number.isSafeInteger(quantity)||quantity<1)throw new Error('Obat atau jumlah tidak valid.');if(med.requires_prescription&&!body.prescriptionId)throw new Error(`Obat ${med.name} memerlukan resep yang sudah disetujui.`);if(med.stock<quantity)throw new Error(`Stok ${med.name} tidak mencukupi.`);return {med,quantity};}));
    if(body.prescriptionId){const rx=await get("SELECT * FROM prescriptions WHERE id=? AND status='approved'",body.prescriptionId);if(!rx)return json(res,{success:false,message:'Resep tidak ditemukan atau belum disetujui.'},409);const prescribedIds=new Set((await all('SELECT medicine_id FROM order_items WHERE order_id=?',rx.order_id)).map(row=>row.medicine_id));if(lines.some(({med})=>med.requires_prescription&&!prescribedIds.has(med.id)))return json(res,{success:false,message:'Resep yang disetujui tidak mencakup semua obat resep dalam transaksi.'},409);}
    const subtotal=lines.reduce((sum,line)=>sum+line.med.price*line.quantity,0),discount=Number(body.discount||0);
    if(!safeInteger(discount)||discount>subtotal)return json(res,{success:false,message:'Diskon tidak valid.'},400);
    if(paymentMethod==='cash'&&!await get("SELECT id FROM cash_sessions WHERE actor_id=? AND status='open'",req.user.id))return json(res,{success:false,message:'Buka sesi kas sebelum menerima pembayaran tunai di POS.'},409);if(paymentMethod==='cash'&&discount>subtotal)return json(res,{success:false,message:'Diskon melebihi subtotal.'},400);
    const saleId=id('sale'),invoice=`POS-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${Math.random().toString(36).slice(2,8).toUpperCase()}`;
    const commitSale = transaction(async () =>{
      await run('INSERT INTO sales (id,invoice_number,customer_id,subtotal,discount,total,payment_method,status,actor_id) VALUES (?,?,?,?,?,?,?,?,?)',saleId,invoice,body.customerId||null,subtotal,discount,subtotal-discount,paymentMethod,'completed',req.user.id);
      for(const {med,quantity} of lines){
        await run('UPDATE medicines SET stock=stock-?,updated_at=datetime(\'now\') WHERE id=? AND stock>=?',quantity,med.id,quantity);
        if(!(await run('SELECT 1')).rowCount)throw new Error(`Stok ${med.name} berubah dan tidak mencukupi.`);
        let remaining=quantity;
        const batches=await all("SELECT id,quantity FROM batches WHERE medicine_id=? AND quantity>0 ORDER BY expires_at IS NULL,expires_at,received_at",med.id);
        for(const batch of batches){if(!remaining)break;const take=Math.min(remaining,batch.quantity);await run('UPDATE batches SET quantity=quantity-? WHERE id=?',take,batch.id);remaining-=take;}
        await run('INSERT INTO sale_items (id,sale_id,medicine_id,quantity,unit_price,line_total) VALUES (?,?,?,?,?,?)',id('si'),saleId,med.id,quantity,med.price,med.price*quantity);
        await run('INSERT INTO stock_movements (id,medicine_id,movement_type,quantity,reference_type,reference_id,notes,actor_id) VALUES (?,?,?,?,?,?,?,?)',id('mov'),med.id,'out',quantity,'sale',saleId,`Penjualan ${invoice}`,req.user.id);
      }
      if(paymentMethod==='cash'){const session=await get("SELECT id FROM cash_sessions WHERE actor_id=? AND status='open'",req.user.id);if(session)await run('INSERT INTO cash_transactions (id,session_id,transaction_type,amount,category,description,reference_type,reference_id,actor_id) VALUES (?,?,?,?,?,?,?,?,?)',id('cash'),session.id,'in',subtotal-discount,'Penjualan',`Penjualan ${invoice}`,'sale',saleId,req.user.id);}
      await audit(req,'pos.sale.create','sale',saleId,{invoice,total:subtotal-discount,itemCount:lines.length});
    })();
    return json(res,{success:true,data:{id:saleId,invoiceNumber:invoice,subtotal,discount,total:subtotal-discount,paymentMethod,items:lines.map(({med,quantity})=>({medicineId:med.id,name:med.name,quantity,unitPrice:med.price}))}},201);
  }catch(e){return recordError(res,e);}
});
router.post('/pos/sales/:id/returns', authMiddleware, requireRole('staff'), async (req,res) => {
  const sale=await get("SELECT * FROM sales WHERE id=? AND status='completed'",req.params.id);if(!sale)return json(res,{success:false,message:'Penjualan tidak ditemukan atau tidak dapat diretur.'},404);
  const medicineId=String(req.body.medicineId||''),quantity=Number(req.body.quantity),reason=String(req.body.reason||'').trim();
  if(!safeInteger(quantity,1)||!reason)return json(res,{success:false,message:'Jumlah retur dan alasan wajib valid.'},400);
  const line=await get('SELECT * FROM sale_items WHERE sale_id=? AND medicine_id=?',sale.id,medicineId);if(!line)return json(res,{success:false,message:'Obat tidak ditemukan pada transaksi.'},404);
  const previouslyReturned=(await get('SELECT COALESCE(SUM(quantity),0) AS quantity FROM sale_returns WHERE sale_id=? AND medicine_id=?',sale.id,medicineId)).quantity;
  if(quantity>line.quantity-previouslyReturned)return json(res,{success:false,message:'Jumlah retur melebihi sisa kuantitas yang dapat diretur.'},409);
  const returnId=id('ret'),refundAmount=Math.round(line.unit_price*quantity);
  await transaction(async () =>{await run('INSERT INTO sale_returns (id,sale_id,medicine_id,quantity,refund_amount,reason,actor_id) VALUES (?,?,?,?,?,?,?)',returnId,sale.id,medicineId,quantity,refundAmount,reason.slice(0,500),req.user.id);await run("UPDATE medicines SET stock=stock+?,updated_at=datetime('now') WHERE id=?",quantity,medicineId);const sourceBatch=await get('SELECT batch_id FROM sale_items WHERE sale_id=? AND medicine_id=?',sale.id,medicineId)?.batch_id;const returnedBatch=sourceBatch&&await get('SELECT id FROM batches WHERE id=?',sourceBatch)?sourceBatch:null;await run('INSERT INTO stock_movements (id,medicine_id,batch_id,movement_type,quantity,reference_type,reference_id,notes,actor_id) VALUES (?,?,?,?,?,?,?,?,?)',id('mov'),medicineId,returnedBatch,'in',quantity,'sale_return',returnId,`Retur penjualan ${sale.invoice_number}: ${reason}`,req.user.id);await audit(req,'pos.sale.return','sale',sale.id,{returnId,medicineId,quantity,refundAmount,reason});});
  return json(res,{success:true,data:{id:returnId,saleId:sale.id,medicineId,quantity,refundAmount}},201);
});
router.get('/pos/sales', authMiddleware, requireRole('staff'), async (req,res)=>{ const sales=await all('SELECT s.*,u.name AS actor_name FROM sales s LEFT JOIN users u ON u.id=s.actor_id ORDER BY s.sold_at DESC LIMIT 500'); const data=await Promise.all(sales.map(async s=>({...s,actorName:s.actor_name,items:await all('SELECT si.*,m.name AS medicine_name FROM sale_items si JOIN medicines m ON m.id=si.medicine_id WHERE si.sale_id=?',s.id)}))); return res.json({success:true,data}); });
router.get('/reports/export-excel', ...staff, async (req,res) => { const orders=await all('SELECT * FROM orders ORDER BY created_at DESC'); const rows=await Promise.all(orders.map(async (o,i)=>({'No.':i+1,'No. Faktur / Invoice':o.invoice_number,'Tanggal & Waktu':o.created_at,'Nama Pelanggan':o.customer_name,'No. Telepon':o.customer_phone,'Rincian Obat':(await all('SELECT medicine_name,quantity,unit FROM order_items WHERE order_id=?',o.id)).map(x=>`${x.medicine_name} (${x.quantity} ${x.unit})`).join(', '),'Total Akhir (Rp)':o.grand_total,'Status Pembayaran':o.payment_status,'Status Pengiriman':o.order_status}))); return exportXlsx(res,rows,'Laporan Penjualan','Laporan_Penjualan_Apotek_Vitaria'); });
router.get('/reports/export-stock-excel', ...staff, async (req,res) => exportXlsx(res, (await all('SELECT * FROM medicines ORDER BY stock,name')).map((m,i)=>({'No.':i+1,'Nama Obat':m.name,'Stok':m.stock,'Harga Jual':m.price,'Batas Stok Minimum':m.min_stock})), 'Laporan Stok Farmasi','Laporan_Stok_Apotek_Vitaria'));

router.get('/medicines', async (req,res) => { const meds=(await all('SELECT * FROM medicines ORDER BY requires_prescription DESC,name')).map(medicineView); return res.json({success:true,count:meds.length,data:meds}); });
router.get('/categories', authMiddleware, requireRole('inventory'), async (req,res) => res.json({success:true,data:(await all('SELECT * FROM categories ORDER BY name')).map(c=>({id:c.id,name:c.name,description:c.description,createdAt:c.created_at}))}));
router.post('/categories', authMiddleware, requireRole('admin'), async (req,res) => {const name=String(req.body.name||'').trim();if(!name)return json(res,{success:false,message:'Nama kategori wajib diisi.'},400);const cid=id('cat');try{await run('INSERT INTO categories (id,name,description) VALUES (?,?,?)',cid,name,String(req.body.description||'').slice(0,500));await audit(req,'category.create','category',cid,{name});return json(res,{success:true,data:await get('SELECT * FROM categories WHERE id=?',cid)},201);}catch(e){return json(res,{success:false,message:'Kategori sudah ada atau data tidak valid.'},409);}});
router.put('/categories/:id', authMiddleware, requireRole('admin'), async (req,res) => {const name=String(req.body.name||'').trim();if(!name)return json(res,{success:false,message:'Nama kategori wajib diisi.'},400);try{const r=await run("UPDATE categories SET name=?,description=?,updated_at=datetime('now') WHERE id=?",name,String(req.body.description||'').slice(0,500),req.params.id);if(!r.rowCount)return json(res,{success:false,message:'Kategori tidak ditemukan.'},404);await audit(req,'category.update','category',req.params.id,{name});return res.json({success:true});}catch(e){return json(res,{success:false,message:'Nama kategori sudah digunakan.'},409);}});
router.delete('/categories/:id', authMiddleware, requireRole('admin'), async (req,res) => {const category=await get('SELECT * FROM categories WHERE id=?',req.params.id);if(!category)return json(res,{success:false,message:'Kategori tidak ditemukan.'},404);if(await get('SELECT id FROM medicines WHERE category=? LIMIT 1',category.name))return json(res,{success:false,message:'Kategori masih digunakan oleh obat; ubah kategorinya terlebih dahulu.'},409);await run('DELETE FROM categories WHERE id=?',category.id);await audit(req,'category.delete','category',category.id,{name:category.name});return res.json({success:true});});
router.post('/medicines', authMiddleware, requireRole('inventory'), async (req,res) => {
  try {
    const b=req.body,name=String(b.name||'').trim(),price=Number(b.sellingPrice??b.price??0),stock=Number(b.totalStock??b.stock??0),minStock=Number(b.minStock??10);
    if(!name||!safeInteger(price)||!safeInteger(stock)||!safeInteger(minStock))return json(res,{success:false,message:'Nama, harga, dan stok obat harus valid.'},400);
    const mid=id('med'),rx=Number(Boolean(b.requiresPrescription??b.medicineClass==='Keras / Resep'));
    await transaction(async () =>{
      await run('INSERT INTO medicines (id,name,generic_name,category,dosage_form,strength,unit,price,stock,min_stock,requires_prescription,manufacturer,description,image_url,barcode) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',mid,name,b.genericName||'',b.category||'Obat Umum',b.dosageForm||'tablet',b.strength||'',b.unit||'strip',price,stock,minStock,rx,b.manufacturer||'',b.description||'',b.imageUrl||'/vitaria.jpg',String(b.barcode||'').trim()||null);
      if(stock>0){const bid=id('bat');await run('INSERT INTO batches (id,medicine_id,batch_number,quantity,purchase_price,selling_price) VALUES (?,?,?,?,?,?)',bid,mid,`INITIAL-${mid}`,stock,Number(b.purchasePrice)||0,price);await run('INSERT INTO stock_movements (id,medicine_id,batch_id,movement_type,quantity,reference_type,reference_id,notes,actor_id) VALUES (?,?,?,?,?,?,?,?,?)',id('mov'),mid,bid,'in',stock,'initial_stock',mid,'Stok awal saat pembuatan katalog',req.user.id);}
      await audit(req,'medicine.create','medicine',mid,{name,stock});
    });
    return json(res,{success:true,data:medicineView(await get('SELECT * FROM medicines WHERE id=?',mid))},201);
  } catch(e){return recordError(res,e);}
});
router.put('/medicines/:id', authMiddleware, requireRole('inventory'), async (req,res) => { const keys={name:'name',genericName:'generic_name',category:'category',dosageForm:'dosage_form',strength:'strength',unit:'unit',sellingPrice:'price',totalStock:'stock',minStock:'min_stock',manufacturer:'manufacturer',description:'description',barcode:'barcode'}; const sets=[], vals=[]; for(const [key,col] of Object.entries(keys)) if(req.body[key]!=null){sets.push(`${col}=?`);vals.push(req.body[key]);} if(req.body.requiresPrescription!=null || req.body.medicineClass!=null){sets.push('requires_prescription=?');vals.push(Number(Boolean(req.body.requiresPrescription ?? req.body.medicineClass==='Keras / Resep')));} if(!sets.length)return json(res,{success:false,message:'Tidak ada perubahan.'},400); sets.push("updated_at=datetime('now')"); const r=await run(`UPDATE medicines SET ${sets.join(',')} WHERE id=?`,...vals,req.params.id); return json(res,{success:r.rowCount>0,message:r.rowCount?'Data obat berhasil diperbarui.':'Obat tidak ditemukan.'},r.rowCount?200:404); });
router.patch('/medicines/:id/stock', authMiddleware, requireRole('inventory'), async (req,res) => {
  const amount=Number(req.body.quantityChanged),type=String(req.body.type||'');
  if(!Number.isSafeInteger(amount)||amount<0||!['in','out','adjustment'].includes(type))return json(res,{success:false,message:'Jumlah atau jenis penyesuaian stok tidak valid.'},400);
  const med=await get('SELECT id,stock FROM medicines WHERE id=?',req.params.id);if(!med)return json(res,{success:false,message:'Obat tidak ditemukan.'},404);
  const after=type==='adjustment'?amount:med.stock+(type==='out'?-amount:amount);
  if(after<0)return json(res,{success:false,message:'Stok tidak mencukupi untuk pengurangan.'},409);
  const delta=after-med.stock;
  await transaction(async () =>{
    await run("UPDATE medicines SET stock=?,updated_at=datetime('now') WHERE id=?",after,med.id);
    await run('INSERT INTO stock_movements (id,medicine_id,movement_type,quantity,reference_type,notes,actor_id) VALUES (?,?,?,?,?,?,?)',id('mov'),med.id,delta<0?'out':'in',Math.abs(delta),'adjustment',String(req.body.reason||'Penyesuaian stok').slice(0,500),req.user.id);
    await audit(req,'stock.adjust','medicine',med.id,{type,quantityBefore:med.stock,quantityAfter:after,delta,reason:String(req.body.reason||'').slice(0,300)});
  });
  return res.json({success:true,message:`Stok diperbarui dari ${med.stock} menjadi ${after}.`,data:{medicineId:med.id,stock:after,delta}});
});
router.delete('/medicines/:id', authMiddleware, requireRole('inventory'), async (req,res) => { const r=await run('DELETE FROM medicines WHERE id=?',req.params.id); return json(res,{success:r.rowCount>0,message:'Obat berhasil dihapus.'},r.rowCount?200:404); });

router.get('/consultations', authMiddleware, async (req,res) => { const isStaff=roles.staff.includes(req.user.role); const rows=isStaff?await all('SELECT * FROM consultation_messages ORDER BY created_at'):await all('SELECT * FROM consultation_messages WHERE customer_id=? ORDER BY created_at',req.user.id); return res.json({success:true,data:rows.map(r=>({id:r.id,customerId:r.customer_id,sender:r.sender,senderName:r.sender_name,text:r.text,imageUrl:r.image_url,imageCaption:r.image_caption,audioUrl:r.audio_url,audioDuration:r.audio_duration,timestamp:new Date(r.created_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}),status:r.status,createdAt:r.created_at}))}); });
router.post('/consultations', authMiddleware, async (req,res) => {
  const b=req.body,isStaff=roles.staff.includes(req.user.role),customerId=isStaff?String(b.customerId||''):req.user.id;
  if(!customerId||!await get('SELECT id FROM users WHERE id=?',customerId))return json(res,{success:false,message:'Pelanggan tidak ditemukan.'},404);
  if(!isStaff&&b.customerId&&String(b.customerId)!==String(req.user.id))return json(res,{success:false,message:'Tidak diizinkan mengirim pesan atas nama pengguna lain.'},403);
  const sender=isStaff?'pharmacist':'customer',mid=id('msg'),senderName=isStaff?req.user.name:req.user.name;
  const text=String(b.text||'').slice(0,5000),imageUrl=String(b.imageUrl||''),audioUrl=String(b.audioUrl||'');
  if(imageUrl.length>8_000_000||audioUrl.length>8_000_000)return json(res,{success:false,message:'Lampiran terlalu besar.'},413);
  await run('INSERT INTO consultation_messages (id,customer_id,sender,sender_name,text,image_url,image_caption,audio_url,audio_duration,status) VALUES (?,?,?,?,?,?,?,?,?,?)',mid,customerId,sender,senderName,text,imageUrl,String(b.imageCaption||'').slice(0,500),audioUrl,Math.max(0,Number(b.audioDuration)||0),'sent');
  return json(res,{success:true,data:{id:mid,customerId,sender,senderName,text,imageUrl,imageCaption:b.imageCaption||'',audioUrl,audioDuration:Math.max(0,Number(b.audioDuration)||0),status:'sent'}},201);
});

router.get('/medications', authMiddleware, async (req,res) => { const medications=(await all('SELECT * FROM user_medications WHERE user_id=? ORDER BY created_at DESC',req.user.id)).map(r=>({id:r.id,userId:r.user_id,name:r.name,dosageForm:r.dosage_form,strength:r.strength,category:r.category,dosePerTake:r.dose_per_take,doseUnit:r.dose_unit,frequency:r.frequency,times:JSON.parse(r.times||'["08:00"]'),instructions:r.instructions,startDate:r.start_date,endDate:r.end_date,status:r.status,notes:r.notes,reminderEnabled:!!r.reminder_enabled,reminderSound:!!r.reminder_sound,createdAt:r.created_at})); const logs=(await all('SELECT * FROM medication_logs WHERE user_id=? ORDER BY actual_time DESC LIMIT 100',req.user.id)).map(r=>({id:r.id,medicationId:r.medication_id,scheduleTime:r.schedule_time,actualTime:r.actual_time,status:r.status,note:r.note})); return res.json({success:true,medications,logs}); });
router.post('/medications', authMiddleware, async (req,res) => { const b=req.body; if(!b.name?.trim()) return json(res,{success:false,message:'Nama obat wajib diisi.'},400); const mid=id('umed'), times=Array.isArray(b.times)?b.times:['08:00']; await run('INSERT INTO user_medications (id,user_id,name,dosage_form,strength,category,dose_per_take,dose_unit,frequency,times,instructions,start_date,end_date,notes,reminder_enabled,reminder_sound) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',mid,req.user.id,b.name.trim(),b.dosageForm||'tablet',b.strength||'',b.category||'Obat Umum',b.dosePerTake||'1',b.doseUnit||'Tablet',b.frequency||'1x Sehari',JSON.stringify(times),b.instructions||'Sesudah Makan',b.startDate||new Date().toISOString().slice(0,10),b.endDate||'',b.notes||'',Number(b.reminderEnabled!==false),Number(b.reminderSound!==false)); return json(res,{success:true,data:{id:mid,userId:req.user.id,name:b.name,times}},201); });
router.delete('/medications/:id', authMiddleware, async (req,res) => { const r=await run('DELETE FROM user_medications WHERE id=? AND user_id=?',req.params.id,req.user.id); return json(res,{success:r.rowCount>0,message:'Obat pribadi berhasil dihapus.'},r.rowCount?200:404); });
router.post('/medications/log', authMiddleware, async (req,res) => { const {medicationId,scheduleTime,status='taken',note=''}=req.body; if(!await get('SELECT id FROM user_medications WHERE id=? AND user_id=?',medicationId,req.user.id))return json(res,{success:false,message:'Obat tidak ditemukan.'},404); const lid=id('log'); await run('INSERT INTO medication_logs (id,user_id,medication_id,schedule_time,status,note) VALUES (?,?,?,?,?,?)',lid,req.user.id,medicationId,scheduleTime||'',status,note); return json(res,{success:true,data:{id:lid,medicationId,scheduleTime,status,note}},201); });

const audit = async (req, action, entityType, entityId, details = {}) => run('INSERT INTO audit_log (id,actor_id,action,entity_type,entity_id,details,ip_address) VALUES (?,?,?,?,?,?,?)', id('aud'), req.user?.id || null, action, entityType, entityId || null, JSON.stringify(details), req.ip || '');
const safeInteger = (value, min = 0) => Number.isSafeInteger(Number(value)) && Number(value) >= min;
const recordError = (res, error) => json(res, { success: false, message: error.message || 'Permintaan gagal.' }, /valid|wajib|tidak ditemukan|tidak mencukupi|sudah ada/i.test(error.message) ? 400 : 500);

// Privileged user administration. Roles are limited to values accepted by the core schema.
router.get('/admin/users', authMiddleware, requireRole('admin'), async (req,res) => { const users=(await all('SELECT id,name,email,phone,role,avatar_url,created_at,updated_at FROM users ORDER BY created_at DESC')).map(userView); return res.json({success:true,count:users.length,data:users}); });
router.post('/admin/users', authMiddleware, requireRole('admin'), async (req,res) => {
  try {
    const b=req.body, name=String(b.name||'').trim(), email=String(b.email||'').trim().toLowerCase(), role=String(b.role||'');
    if(!name || !email.includes('@') || !b.password || String(b.password).length<6 || !supportedRoles.includes(role)) return json(res,{success:false,message:'Nama, email valid, kata sandi minimal 6 karakter, dan peran yang diizinkan wajib diisi.'},400);
    if(await get('SELECT id FROM users WHERE email=?',email)) return json(res,{success:false,message:'Email sudah terdaftar.'},409);
    const uid=id('usr'); await run('INSERT INTO users (id,name,email,phone,password_hash,role,avatar_url) VALUES (?,?,?,?,?,?,?)',uid,name,email,String(b.phone||''),bcrypt.hashSync(String(b.password),10),role,'');
    await audit(req,'user.create','user',uid,{role,email});
    return json(res,{success:true,data:userView(await get('SELECT * FROM users WHERE id=?',uid))},201);
  } catch(e) { return recordError(res,e); }
});
router.patch('/admin/users/:id', authMiddleware, requireRole('admin'), async (req,res) => {
  try {
    const b=req.body, sets=[], vals=[];
    if(b.role!==undefined){ if(!supportedRoles.includes(b.role)) return json(res,{success:false,message:'Peran tidak diizinkan.'},400); sets.push('role=?'); vals.push(b.role); }
    if(b.name!==undefined){ if(!String(b.name).trim()) return json(res,{success:false,message:'Nama wajib diisi.'},400); sets.push('name=?'); vals.push(String(b.name).trim()); }
    if(b.phone!==undefined){ sets.push('phone=?'); vals.push(String(b.phone||'')); }
    if(b.password!==undefined){ if(String(b.password).length<6)return json(res,{success:false,message:'Kata sandi minimal 6 karakter.'},400); sets.push('password_hash=?'); vals.push(bcrypt.hashSync(String(b.password),10)); }
    if(!sets.length)return json(res,{success:false,message:'Tidak ada perubahan.'},400);
    sets.push("updated_at=datetime('now')"); const result=await run(`UPDATE users SET ${sets.join(',')} WHERE id=?`,...vals,req.params.id);
    if(!result.rowCount)return json(res,{success:false,message:'Pengguna tidak ditemukan.'},404);
    await audit(req,'user.update','user',req.params.id,{changed:Object.keys(b).filter(k=>['role','name','phone','password'].includes(k))});
    return json(res,{success:true,data:userView(await get('SELECT * FROM users WHERE id=?',req.params.id))});
  } catch(e) { return recordError(res,e); }
});

router.get('/inventory/batches', authMiddleware, requireRole('inventory'), async (req,res) => {
  const rows=await all(`SELECT b.*,m.name AS medicine_name,m.unit,s.name AS supplier_name FROM batches b JOIN medicines m ON m.id=b.medicine_id LEFT JOIN suppliers s ON s.id=b.supplier_id ORDER BY b.expires_at IS NULL,b.expires_at,b.received_at DESC`);
  return res.json({success:true,count:rows.length,data:rows.map(x=>({id:x.id,medicineId:x.medicine_id,medicineName:x.medicine_name,batchNumber:x.batch_number,quantity:x.quantity,stock:x.quantity,unit:x.unit,purchasePrice:x.purchase_price,sellingPrice:x.selling_price,supplierId:x.supplier_id,supplierName:x.supplier_name,expiryDate:x.expires_at,manufacturedAt:x.manufactured_at,receivedAt:x.received_at}))});
});
router.post('/inventory/batches', authMiddleware, requireRole('purchasing'), async (req,res) => {
  try {
    const b=req.body, qty=Number(b.quantity), med=await get('SELECT * FROM medicines WHERE id=?',b.medicineId);
    if(!med || !String(b.batchNumber||'').trim() || !safeInteger(qty,1)) throw new Error('Obat, nomor batch, dan jumlah penerimaan yang valid wajib diisi.');
    if(b.supplierId && !await get('SELECT id FROM suppliers WHERE id=?',b.supplierId)) throw new Error('Pemasok tidak ditemukan.');
    const bid=id('bat'); await transaction(async () =>{await run('INSERT INTO batches (id,medicine_id,supplier_id,batch_number,quantity,purchase_price,selling_price,manufactured_at,expires_at) VALUES (?,?,?,?,?,?,?,?,?)',bid,med.id,b.supplierId||null,String(b.batchNumber).trim(),qty,Number(b.purchasePrice)||0,b.sellingPrice==null?null:Number(b.sellingPrice),b.manufacturedAt||null,b.expiryDate||b.expiresAt||null); await run("UPDATE medicines SET stock=stock+?,updated_at=datetime('now') WHERE id=?",qty,med.id); await run('INSERT INTO stock_movements (id,medicine_id,batch_id,movement_type,quantity,reference_type,reference_id,notes,actor_id) VALUES (?,?,?,?,?,?,?,?,?)',id('mov'),med.id,bid,'in',qty,'batch',bid,String(b.notes||'Penerimaan batch'),req.user.id); await audit(req,'batch.receive','batch',bid,{medicineId:med.id,quantity:qty});});
    return json(res,{success:true,data:await get('SELECT * FROM batches WHERE id=?',bid)},201);
  } catch(e) { return recordError(res,e); }
});
router.get('/stocktakes', authMiddleware, requireRole('inventory'), async (req,res) => {
  const rows=await all(`SELECT st.id,st.notes,st.actor_id,st.created_at,(SELECT COUNT(*) FROM stocktake_items si WHERE si.stocktake_id=st.id)+(SELECT COUNT(*) FROM stocktake_batch_items sbi WHERE sbi.stocktake_id=st.id) AS item_count,(SELECT COUNT(*) FROM stocktake_items si WHERE si.stocktake_id=st.id AND si.difference<>0)+(SELECT COUNT(*) FROM stocktake_batch_items sbi WHERE sbi.stocktake_id=st.id AND sbi.difference<>0) AS changed_count FROM stocktakes st ORDER BY st.created_at DESC LIMIT 100`);
  const data=await Promise.all(rows.map(async row=>({...row,items:await all('SELECT si.id,si.stocktake_id,si.medicine_id,si.system_quantity,si.counted_quantity,si.difference,si.reason,si.created_at,m.name AS medicine_name,m.unit,NULL AS batch_number FROM stocktake_items si JOIN medicines m ON m.id=si.medicine_id WHERE si.stocktake_id=? UNION ALL SELECT sbi.id,sbi.stocktake_id,sbi.medicine_id,sbi.system_quantity,sbi.counted_quantity,sbi.difference,sbi.reason,sbi.created_at,m.name AS medicine_name,m.unit,b.batch_number FROM stocktake_batch_items sbi JOIN medicines m ON m.id=sbi.medicine_id JOIN batches b ON b.id=sbi.batch_id WHERE sbi.stocktake_id=? ORDER BY medicine_name,batch_number',row.id,row.id)})));
  return res.json({success:true,count:rows.length,data});
});
router.post('/stocktakes', authMiddleware, requireRole('inventory'), async (req,res) => {
  const items=req.body.items,notes=String(req.body.notes||'').trim();
  if(!Array.isArray(items)||items.length<1||items.length>1000)return json(res,{success:false,message:'Daftar stok opname wajib berisi 1–1000 item.'},400);
  const normalized=[],seen=new Set();
  for(const item of items){const medicineId=String(item?.medicineId||'');const batchId=String(item?.batchId||'');const counted=Number(item?.countedQuantity);const reason=String(item?.reason||'').trim();if(!medicineId||item?.countedQuantity===undefined||item?.countedQuantity===null||String(item.countedQuantity).trim()===''||!safeInteger(counted)){return json(res,{success:false,message:'Obat dan hasil hitung harus berupa data valid; jumlah tidak boleh negatif.'},400);}const key=batchId?`batch:${batchId}`:`medicine:${medicineId}`;if(seen.has(key)||[...seen].some(existing=>existing!==key&&(existing===`medicine:${medicineId}`||key===`medicine:${medicineId}`&&existing.startsWith('batch:'))))return json(res,{success:false,message:'Obat/batch duplikat atau opname total obat dan batch yang sama tidak boleh dicampur.'},400);seen.add(key);const med=await get('SELECT id,name,stock FROM medicines WHERE id=?',medicineId);if(!med)return json(res,{success:false,message:`Obat ${medicineId} tidak ditemukan.`},404);const batch=batchId?await get('SELECT id,medicine_id,batch_number,quantity FROM batches WHERE id=?',batchId):null;if(batchId&&(!batch||batch.medicine_id!==medicineId))return json(res,{success:false,message:`Batch untuk ${med.name} tidak ditemukan.`},404);const system=batch?batch.quantity:med.stock;const difference=counted-system;if(difference!==0&&!reason)return json(res,{success:false,message:`Alasan wajib diisi untuk selisih ${batch?`batch ${batch.batch_number}`:med.name}.`},400);normalized.push({medicineId,medicineName:med.name,batchId:batch?.id||null,batchNumber:batch?.batch_number||null,system,counted,difference,reason:reason.slice(0,500)});}
  const stocktakeId=id('stocktake');
  try{await transaction(async () =>{await run('INSERT INTO stocktakes (id,notes,actor_id) VALUES (?,?,?)',stocktakeId,notes.slice(0,1000),req.user.id);for(const item of normalized){if(item.batchId){await run('INSERT INTO stocktake_batch_items (id,stocktake_id,batch_id,medicine_id,system_quantity,counted_quantity,difference,reason) VALUES (?,?,?,?,?,?,?,?)',id('stb'),stocktakeId,item.batchId,item.medicineId,item.system,item.counted,item.difference,item.reason);}else{await run('INSERT INTO stocktake_items (id,stocktake_id,medicine_id,system_quantity,counted_quantity,difference,reason) VALUES (?,?,?,?,?,?,?)',id('sti'),stocktakeId,item.medicineId,item.system,item.counted,item.difference,item.reason);}if(item.difference!==0){if(item.batchId){await run('UPDATE batches SET quantity=? WHERE id=? AND quantity=?',item.counted,item.batchId,item.system);if(!(await run('SELECT 1')).rowCount)throw new Error(`Stok batch ${item.batchNumber} berubah selama opname; muat ulang dan ulangi.`);await run("UPDATE medicines SET stock=stock+?,updated_at=datetime('now') WHERE id=? AND stock+?>=0",item.difference,item.medicineId,item.difference);if(!(await run('SELECT 1')).rowCount)throw new Error(`Stok total ${item.medicineName} tidak cukup untuk penyesuaian batch.`);}else{await run("UPDATE medicines SET stock=?,updated_at=datetime('now') WHERE id=? AND stock=?",item.counted,item.medicineId,item.system);if(!(await run('SELECT 1')).rowCount)throw new Error(`Stok ${item.medicineName} berubah selama opname; muat ulang dan ulangi.`);}const type=item.difference>0?'in':'out';await run('INSERT INTO stock_movements (id,medicine_id,batch_id,movement_type,quantity,reference_type,reference_id,notes,actor_id) VALUES (?,?,?,?,?,?,?,?,?)',id('mov'),item.medicineId,item.batchId,type,Math.abs(item.difference),'stocktake',stocktakeId,`Stok opname ${item.batchNumber?`batch ${item.batchNumber}`:'total'}: ${item.reason}`,req.user.id);}}await audit(req,'inventory.stocktake.complete','stocktake',stocktakeId,{itemCount:normalized.length,changedCount:normalized.filter(item=>item.difference!==0).length});});}catch(error){return json(res,{success:false,message:error instanceof Error?error.message:'Gagal menyimpan stok opname.'},409);}
  return json(res,{success:true,data:{id:stocktakeId,itemCount:normalized.length,changedCount:normalized.filter(item=>item.difference!==0).length,items:normalized}},201);
});
router.post('/inventory/disposals', authMiddleware, requireRole('inventory'), async (req,res) => {
  const medicineId=String(req.body.medicineId||''),batchId=String(req.body.batchId||''),quantity=Number(req.body.quantity),disposition=String(req.body.disposition||''),reason=String(req.body.reason||'').trim();
  if(!medicineId||!safeInteger(quantity,1)||!['damaged','expired'].includes(disposition)||!reason)return json(res,{success:false,message:'Obat, jumlah positif, jenis barang rusak/kedaluwarsa, dan alasan wajib diisi.'},400);
  const medicine=await get('SELECT id,name,stock FROM medicines WHERE id=?',medicineId);if(!medicine)return json(res,{success:false,message:'Obat tidak ditemukan.'},404);
  const batch=batchId?await get('SELECT id,medicine_id,quantity,expires_at,batch_number FROM batches WHERE id=?',batchId):null;
  if(batchId&&(!batch||batch.medicine_id!==medicineId))return json(res,{success:false,message:'Batch tidak ditemukan untuk obat tersebut.'},404);
  if(batch&&batch.quantity<quantity||medicine.stock<quantity)return json(res,{success:false,message:'Jumlah pengeluaran melebihi stok tersedia.'},409);
  if(disposition==='expired'&&batch&&(!batch.expires_at||batch.expires_at>new Date().toISOString().slice(0,10)))return json(res,{success:false,message:'Batch belum tercatat kedaluwarsa.'},400);
  const disposalId=id('disp');
  try{await transaction(async () =>{await run('INSERT INTO inventory_disposals (id,medicine_id,batch_id,quantity,disposition,reason,actor_id) VALUES (?,?,?,?,?,?,?)',disposalId,medicineId,batch?.id||null,quantity,disposition,reason.slice(0,500),req.user.id);await run("UPDATE medicines SET stock=stock-?,updated_at=datetime('now') WHERE id=? AND stock>=?",quantity,medicineId,quantity);if(!(await run('SELECT 1')).rowCount)throw new Error('Stok obat berubah; muat ulang sebelum mencoba lagi.');if(batch)await run('UPDATE batches SET quantity=quantity-? WHERE id=? AND quantity>=?',quantity,batch.id,quantity);if(batch&&!(await run('SELECT 1')).rowCount)throw new Error('Stok batch berubah; muat ulang sebelum mencoba lagi.');await run('INSERT INTO stock_movements (id,medicine_id,batch_id,movement_type,quantity,reference_type,reference_id,notes,actor_id) VALUES (?,?,?,?,?,?,?,?,?)',id('mov'),medicineId,batch?.id||null,'out',quantity,'inventory_disposal',disposalId,`${disposition==='expired'?'Kedaluwarsa':'Rusak'}: ${reason}`,req.user.id);await audit(req,'inventory.disposal.create','inventory_disposal',disposalId,{medicineId,batchId:batch?.id||null,quantity,disposition,reason});});}catch(error){return json(res,{success:false,message:error instanceof Error?error.message:'Gagal mencatat pengeluaran stok.'},409);}
  return json(res,{success:true,data:await get('SELECT * FROM inventory_disposals WHERE id=?',disposalId)},201);
});
router.get('/inventory/disposals', authMiddleware, requireRole('inventory'), async (req,res) => {const rows=await all('SELECT d.*,m.name AS medicine_name,b.batch_number FROM inventory_disposals d JOIN medicines m ON m.id=d.medicine_id LEFT JOIN batches b ON b.id=d.batch_id ORDER BY d.created_at DESC LIMIT 200');return res.json({success:true,count:rows.length,data:rows});});
router.get('/stock-movements', authMiddleware, requireRole('inventory'), async (req,res) => { const rows=await all('SELECT sm.*,m.name AS medicine_name,b.batch_number FROM stock_movements sm JOIN medicines m ON m.id=sm.medicine_id LEFT JOIN batches b ON b.id=sm.batch_id ORDER BY sm.created_at DESC LIMIT 500'); return res.json({success:true,count:rows.length,data:rows.map(x=>({id:x.id,medicineId:x.medicine_id,medicineName:x.medicine_name,batchId:x.batch_id,batchNumber:x.batch_number,type:x.movement_type,quantity:x.quantity,referenceType:x.reference_type,referenceId:x.reference_id,notes:x.notes,actorId:x.actor_id,createdAt:x.created_at}))}); });

const supplierView = x => ({id:x.id,name:x.name,contactName:x.contact_name,phone:x.phone,email:x.email,address:x.address,notes:x.notes,active:!!x.active,createdAt:x.created_at,updatedAt:x.updated_at});
router.get('/suppliers', authMiddleware, requireRole('supplierAdmin'), async (req,res) => { const rows=await all('SELECT * FROM suppliers ORDER BY name'); return res.json({success:true,count:rows.length,data:rows.map(supplierView)}); });
router.post('/suppliers', authMiddleware, requireRole('supplierAdmin'), async (req,res) => { try { const b=req.body,name=String(b.name||'').trim(); if(!name)throw new Error('Nama pemasok wajib diisi.'); const sid=id('sup'); await run('INSERT INTO suppliers (id,name,contact_name,phone,email,address,notes) VALUES (?,?,?,?,?,?,?)',sid,name,b.contactName||'',b.phone||'',b.email||'',b.address||'',b.notes||''); await audit(req,'supplier.create','supplier',sid,{name}); return json(res,{success:true,data:supplierView(await get('SELECT * FROM suppliers WHERE id=?',sid))},201); } catch(e){return recordError(res,e);} });
router.put('/suppliers/:id', authMiddleware, requireRole('supplierAdmin'), async (req,res) => { const b=req.body, keys={name:'name',contactName:'contact_name',phone:'phone',email:'email',address:'address',notes:'notes',active:'active'},sets=[],vals=[]; for(const [k,col] of Object.entries(keys))if(b[k]!==undefined){if(k==='name'&&!String(b[k]).trim())return json(res,{success:false,message:'Nama pemasok wajib diisi.'},400);sets.push(`${col}=?`);vals.push(k==='active'?Number(Boolean(b[k])):b[k]);} if(!sets.length)return json(res,{success:false,message:'Tidak ada perubahan.'},400);sets.push("updated_at=datetime('now')");const r=await run(`UPDATE suppliers SET ${sets.join(',')} WHERE id=?`,...vals,req.params.id);if(!r.rowCount)return json(res,{success:false,message:'Pemasok tidak ditemukan.'},404);await audit(req,'supplier.update','supplier',req.params.id,{changed:Object.keys(b)});return res.json({success:true,data:supplierView(await get('SELECT * FROM suppliers WHERE id=?',req.params.id))}); });
router.delete('/suppliers/:id', authMiddleware, requireRole('supplierAdmin'), async (req,res) => {const r=await run('UPDATE suppliers SET active=0,updated_at=datetime(\'now\') WHERE id=?',req.params.id);if(!r.rowCount)return json(res,{success:false,message:'Pemasok tidak ditemukan.'},404);await audit(req,'supplier.archive','supplier',req.params.id);return res.json({success:true});});

router.post('/purchases/:id/returns', authMiddleware, requireRole('purchasing'), async (req,res) => {
  const purchase=await get('SELECT * FROM purchases WHERE id=?',req.params.id);if(!purchase)return json(res,{success:false,message:'Pembelian tidak ditemukan.'},404);
  const item=await get('SELECT * FROM purchase_items WHERE id=? AND purchase_id=?',req.body.purchaseItemId,purchase.id);if(!item)return json(res,{success:false,message:'Item pembelian tidak ditemukan.'},404);
  const quantity=Number(req.body.quantity),reason=String(req.body.reason||'').trim();if(!safeInteger(quantity,1)||!reason)return json(res,{success:false,message:'Jumlah dan alasan retur wajib valid.'},400);
  const already=(await get('SELECT COALESCE(SUM(quantity),0) AS quantity FROM purchase_returns WHERE purchase_item_id=?',item.id)).quantity;if(quantity>item.quantity-already)return json(res,{success:false,message:'Jumlah retur melebihi sisa barang yang dapat diretur.'},409);
  const medicine=await get('SELECT stock FROM medicines WHERE id=?',item.medicine_id);if(!medicine||medicine.stock<quantity)return json(res,{success:false,message:'Stok tersedia tidak mencukupi untuk retur pemasok.'},409);
  const returnId=id('pret'),refundAmount=Math.round(item.unit_cost*quantity);
  await transaction(async () =>{await run('INSERT INTO purchase_returns (id,purchase_id,purchase_item_id,medicine_id,batch_id,quantity,refund_amount,reason,actor_id) VALUES (?,?,?,?,?,?,?,?,?)',returnId,purchase.id,item.id,item.medicine_id,item.batch_id,quantity,refundAmount,reason.slice(0,500),req.user.id);await run("UPDATE medicines SET stock=stock-?,updated_at=datetime('now') WHERE id=?",quantity,item.medicine_id);if(item.batch_id)await run('UPDATE batches SET quantity=MAX(0,quantity-?) WHERE id=?',quantity,item.batch_id);await run('INSERT INTO stock_movements (id,medicine_id,batch_id,movement_type,quantity,reference_type,reference_id,notes,actor_id) VALUES (?,?,?,?,?,?,?,?,?)',id('mov'),item.medicine_id,item.batch_id,'out',quantity,'purchase_return',returnId,`Retur pemasok: ${reason}`,req.user.id);await audit(req,'purchase.return.create','purchase',purchase.id,{returnId,purchaseItemId:item.id,quantity,refundAmount});});
  return json(res,{success:true,data:{id:returnId,purchaseId:purchase.id,purchaseItemId:item.id,quantity,refundAmount}},201);
});
router.get('/purchases', authMiddleware, requireRole('purchasing'), async (req,res) => { const rows=await all('SELECT p.*,s.name AS supplier_name FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id ORDER BY p.purchased_at DESC'); const data=await Promise.all(rows.map(async p=>({...p,supplierName:p.supplier_name,items:(await all('SELECT pi.*,m.name AS medicine_name,b.batch_number FROM purchase_items pi JOIN medicines m ON m.id=pi.medicine_id LEFT JOIN batches b ON b.id=pi.batch_id WHERE pi.purchase_id=?',p.id)).map(i=>({id:i.id,medicineId:i.medicine_id,medicineName:i.medicine_name,batchId:i.batch_id,batchNumber:i.batch_number,quantity:i.quantity,unitCost:i.unit_cost,lineTotal:i.line_total}))}))); return res.json({success:true,count:rows.length,data}); });
router.get('/supplier-debts', authMiddleware, requireRole('purchasing'), async (req,res) => {
  const rows=await all("SELECT p.*,s.name AS supplier_name,COALESCE((SELECT SUM(pp.amount) FROM purchase_payments pp WHERE pp.purchase_id=p.id),0) AS paid FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.status='received' ORDER BY p.purchased_at DESC");
  return res.json({success:true,data:rows.map(p=>({...p,supplierName:p.supplier_name,balance:Math.max(0,p.total-p.paid),paymentStatus:p.paid>=p.total?'paid':p.paid>0?'partial':'unpaid'}))});
});
router.get('/purchases/:id/account', authMiddleware, requireRole('purchasing'), async (req,res) => {
  const purchase=await get('SELECT * FROM purchases WHERE id=?',req.params.id);if(!purchase)return json(res,{success:false,message:'Pembelian tidak ditemukan.'},404);
  const paid=(await get('SELECT COALESCE(SUM(amount),0) AS total FROM purchase_payments WHERE purchase_id=?',purchase.id)).total;
  const payments=await all('SELECT * FROM purchase_payments WHERE purchase_id=? ORDER BY paid_at DESC',purchase.id);
  return res.json({success:true,data:{purchaseId:purchase.id,total:purchase.total,paid,balance:Math.max(0,purchase.total-paid),status:paid>=purchase.total?'paid':paid>0?'partial':'unpaid',payments}});
});
router.post('/purchases/:id/payments', authMiddleware, requireRole('purchasing'), async (req,res) => {
  const purchase=await get('SELECT * FROM purchases WHERE id=?',req.params.id);if(!purchase)return json(res,{success:false,message:'Pembelian tidak ditemukan.'},404);
  const amount=Number(req.body.amount),paid=(await get('SELECT COALESCE(SUM(amount),0) AS total FROM purchase_payments WHERE purchase_id=?',purchase.id)).total;
  if(!safeInteger(amount,1)||amount>purchase.total-paid)return json(res,{success:false,message:'Jumlah pembayaran harus positif dan tidak melebihi sisa utang.'},400);
  const paymentId=id('pay');await transaction(async () =>{await run('INSERT INTO purchase_payments (id,purchase_id,amount,payment_method,reference,notes,actor_id) VALUES (?,?,?,?,?,?,?)',paymentId,purchase.id,amount,String(req.body.paymentMethod||'cash'),String(req.body.reference||'').slice(0,100),String(req.body.notes||'').slice(0,500),req.user.id);await audit(req,'supplier.payment.create','purchase',purchase.id,{amount,paymentId});});
  return json(res,{success:true,data:await get('SELECT * FROM purchase_payments WHERE id=?',paymentId)},201);
});
router.post('/purchases', authMiddleware, requireRole('purchasing'), async (req,res) => {
  try {
    const b=req.body, items=b.items; if(!Array.isArray(items)||!items.length)throw new Error('Item pembelian wajib diisi.');
    if(b.supplierId&&!await get('SELECT id FROM suppliers WHERE id=?',b.supplierId))throw new Error('Pemasok tidak ditemukan.');
    const lines=await Promise.all(items.map(async x=>{const med=await get('SELECT * FROM medicines WHERE id=?',x.medicineId),qty=Number(x.quantity),cost=Number(x.unitCost??x.purchasePrice??0);if(!med||!safeInteger(qty,1)||!safeInteger(cost))throw new Error('Obat, jumlah, atau harga beli tidak valid.');return {med,qty,cost,batchNumber:String(x.batchNumber||'').trim()||`PO-${Date.now()}-${Math.random().toString(36).slice(2,6)}`,expiryDate:x.expiryDate||null};}));
    const pid=id('pur'), invoice=String(b.invoiceNumber||`PO-${Date.now()}`), total=lines.reduce((n,x)=>n+x.qty*x.cost,0);
    await transaction(async () =>{await run('INSERT INTO purchases (id,supplier_id,invoice_number,status,total,notes) VALUES (?,?,?,?,?,?)',pid,b.supplierId||null,invoice,'received',total,b.notes||'');for(const l of lines){const bid=id('bat');await run('INSERT INTO batches (id,medicine_id,supplier_id,batch_number,quantity,purchase_price,expires_at) VALUES (?,?,?,?,?,?,?)',bid,l.med.id,b.supplierId||null,l.batchNumber,l.qty,l.cost,l.expiryDate);await run("UPDATE medicines SET stock=stock+?,updated_at=datetime('now') WHERE id=?",l.qty,l.med.id);await run('INSERT INTO purchase_items (id,purchase_id,medicine_id,batch_id,quantity,unit_cost,line_total) VALUES (?,?,?,?,?,?,?)',id('pi'),pid,l.med.id,bid,l.qty,l.cost,l.qty*l.cost);await run('INSERT INTO stock_movements (id,medicine_id,batch_id,movement_type,quantity,reference_type,reference_id,notes,actor_id) VALUES (?,?,?,?,?,?,?,?,?)',id('mov'),l.med.id,bid,'in',l.qty,'purchase',pid,`Penerimaan ${invoice}`,req.user.id);}await audit(req,'purchase.receive','purchase',pid,{total,itemCount:lines.length});});
    return json(res,{success:true,data:await get('SELECT * FROM purchases WHERE id=?',pid)},201);
  } catch(e){return recordError(res,e);}
});

router.get('/prescriptions', ...pharmacist, async (req,res) => {const rows=await all('SELECT p.*,u.name AS customer_name,o.invoice_number FROM prescriptions p LEFT JOIN users u ON u.id=p.customer_id LEFT JOIN orders o ON o.id=p.order_id ORDER BY p.created_at DESC');return res.json({success:true,count:rows.length,data:rows.map(p=>({id:p.id,orderId:p.order_id,invoiceNumber:p.invoice_number,customerId:p.customer_id,customerName:p.customer_name,imageUrl:p.image_url,status:p.status,notes:p.notes,reviewedBy:p.reviewed_by,reviewedAt:p.reviewed_at,createdAt:p.created_at}))});});
router.patch('/prescriptions/:id/review', ...pharmacist, async (req,res) => {const status=req.body.status==='approved'||req.body.isApproved===true?'approved':req.body.status==='rejected'||req.body.isApproved===false?'rejected':null;if(!status)return json(res,{success:false,message:'Status tinjauan harus approved atau rejected.'},400);const p=await get('SELECT * FROM prescriptions WHERE id=?',req.params.id);if(!p)return json(res,{success:false,message:'Resep tidak ditemukan.'},404);if(p.status!=='pending')return json(res,{success:false,message:'Resep sudah ditinjau.'},409);await transaction(async () =>{await run("UPDATE prescriptions SET status=?,notes=?,reviewed_by=?,reviewed_at=datetime('now') WHERE id=? AND status='pending'",status,String(req.body.notes||req.body.reason||'').slice(0,1000),req.user.id,p.id);if(p.order_id)await run("UPDATE orders SET order_status=?,courier_notes=CASE WHEN ?='rejected' THEN COALESCE(courier_notes,'') || ? ELSE courier_notes END,staff_verifier_name=?,updated_at=datetime('now') WHERE id=?",status==='approved'?'processing':'prescription_rejected',status,` [Penolakan Resep: ${String(req.body.reason||'').slice(0,300)}]`,req.user.name,p.order_id);await audit(req,`prescription.${status}`,'prescription',p.id,{orderId:p.order_id});});return res.json({success:true,data:await get('SELECT * FROM prescriptions WHERE id=?',p.id)});});

// Persistent cashier sessions and their transaction ledger.
const cashSessionView = async (session) => {
  const totals = await get(`SELECT COALESCE(SUM(CASE WHEN transaction_type='in' THEN amount ELSE -amount END),0) AS net,
    COUNT(*) AS transactionCount FROM cash_transactions WHERE session_id=?`, session.id);
  return { id: session.id, actorId: session.actor_id, openingFloat: session.opening_float,
    closingCount: session.closing_count, expectedCash: session.opening_float + totals.net,
    difference: session.closing_count == null ? null : session.closing_count - session.opening_float - totals.net,
    transactionCount: totals.transactionCount, status: session.status, openedAt: session.opened_at,
    closedAt: session.closed_at, notes: session.notes };
};
router.get('/cash-sessions', ...staff, async (req,res) => {
  const sessions=await all('SELECT cs.*,u.name AS actor_name FROM cash_sessions cs LEFT JOIN users u ON u.id=cs.actor_id ORDER BY cs.opened_at DESC LIMIT 200');
  const transactions=await all(`SELECT ct.*,u.name AS actor_name FROM cash_transactions ct LEFT JOIN users u ON u.id=ct.actor_id ORDER BY ct.transacted_at DESC LIMIT 500`)
    .map(x=>({id:x.id,sessionId:x.session_id,type:x.transaction_type,amount:x.amount,category:x.category,description:x.description,referenceType:x.reference_type,referenceId:x.reference_id,actorId:x.actor_id,actorName:x.actor_name,date:x.transacted_at}));
  const ownOpen=await get("SELECT * FROM cash_sessions WHERE actor_id=? AND status='open'",req.user.id);
  return res.json({success:true,count:sessions.length,openSession:ownOpen?await cashSessionView(ownOpen):null,
    sessions:sessions.map(s=>({...cashSessionView(s),actorName:s.actor_name})),data:sessions.map(s=>({...cashSessionView(s),actorName:s.actor_name})),transactions});
});
router.post('/cash-sessions/open', ...staff, async (req,res) => {
  const openingFloat=Number(req.body.openingFloat??req.body.opening_float??0);
  if(!safeInteger(openingFloat))return json(res,{success:false,message:'Modal awal harus berupa angka nol atau lebih.'},400);
  if(await get("SELECT id FROM cash_sessions WHERE actor_id=? AND status='open'",req.user.id))return json(res,{success:false,message:'Anda sudah memiliki sesi kas yang masih terbuka.'},409);
  const sid=id('session');
  try{await run('INSERT INTO cash_sessions (id,actor_id,opening_float,notes) VALUES (?,?,?,?)',sid,req.user.id,openingFloat,String(req.body.notes||'').slice(0,500));
    await audit(req,'cash.session.open','cash_session',sid,{openingFloat});
    return json(res,{success:true,data:await cashSessionView(await get('SELECT * FROM cash_sessions WHERE id=?',sid))},201);
  }catch(e){if(String(e.code||'').includes('CONSTRAINT'))return json(res,{success:false,message:'Anda sudah memiliki sesi kas yang masih terbuka.'},409);return recordError(res,e);}
});
router.post('/cash-sessions/:id/close', ...staff, async (req,res) => {
  const closingCount=Number(req.body.closingCount??req.body.closing_count);
  if(!safeInteger(closingCount))return json(res,{success:false,message:'Hasil hitung kas harus berupa angka nol atau lebih.'},400);
  const session=await get("SELECT * FROM cash_sessions WHERE id=? AND status='open'",req.params.id);
  if(!session)return json(res,{success:false,message:'Sesi kas terbuka tidak ditemukan.'},404);
  if(session.actor_id!==req.user.id)return json(res,{success:false,message:'Hanya pemilik sesi yang dapat menutupnya.'},403);
  const result=await run("UPDATE cash_sessions SET status='closed',closing_count=?,closed_at=datetime('now'),notes=CASE WHEN ?='' THEN notes ELSE ? END,updated_at=datetime('now') WHERE id=? AND actor_id=? AND status='open'",closingCount,String(req.body.notes||'').slice(0,500),String(req.body.notes||'').slice(0,500),session.id,req.user.id);
  if(!result.rowCount)return json(res,{success:false,message:'Sesi kas telah berubah; muat ulang lalu coba lagi.'},409);
  await audit(req,'cash.session.close','cash_session',session.id,{closingCount});
  return res.json({success:true,data:await cashSessionView(await get('SELECT * FROM cash_sessions WHERE id=?',session.id))});
});
router.post('/cash-sessions/transactions', ...staff, async (req,res) => {
  const b=req.body,type=b.type||b.transactionType,amount=Number(b.amount);
  if(!['in','out'].includes(type)||!safeInteger(amount))return json(res,{success:false,message:'Jenis dan jumlah transaksi kas tidak valid.'},400);
  const session=await get("SELECT id FROM cash_sessions WHERE actor_id=? AND status='open'",req.user.id);
  if(!session)return json(res,{success:false,message:'Buka sesi kas sebelum mencatat transaksi.'},409);
  const tid=id('cash');
  await run('INSERT INTO cash_transactions (id,session_id,transaction_type,amount,category,description,reference_type,reference_id,actor_id) VALUES (?,?,?,?,?,?,?,?,?)',tid,session.id,type,amount,b.category||'',b.description||'',b.referenceType||null,b.referenceId||null,req.user.id);
  await audit(req,'cash.transaction.create','cash_transaction',tid,{sessionId:session.id,type,amount});
  return json(res,{success:true,data:await get('SELECT * FROM cash_transactions WHERE id=?',tid)},201);
});
router.get('/admin/backups/schedule', authMiddleware, requireRole('admin'), async (req,res) => {
  const schedule=await get('SELECT enabled,time_of_day,last_run_date,last_run_at,last_error FROM backup_schedule WHERE id=1');
  return res.json({success:true,data:{enabled:!!schedule.enabled,timeOfDay:schedule.time_of_day,lastRunDate:schedule.last_run_date,lastRunAt:schedule.last_run_at,lastError:schedule.last_error}});
});
router.put('/admin/backups/schedule', authMiddleware, requireRole('admin'), async (req,res) => {
  const enabled=req.body.enabled===true||req.body.enabled===1||req.body.enabled==='true';
  const timeOfDay=String(req.body.timeOfDay||'');
  if(!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(timeOfDay))return json(res,{success:false,message:'Waktu backup harus format HH:MM 24 jam.'},400);
  await run("UPDATE backup_schedule SET enabled=?,time_of_day=?,last_error=NULL,updated_at=datetime('now') WHERE id=1",enabled?1:0,timeOfDay);
  await audit(req,'database.backup.schedule.update','database',null,{enabled,timeOfDay});
  return res.json({success:true,data:{enabled,timeOfDay}});
});
router.get('/admin/backups', authMiddleware, requireRole('admin'), async (req,res) => {
  const directory=path.join(projectRoot,'backups');fs.mkdirSync(directory,{recursive:true});const files=fs.readdirSync(directory).filter(name=>/^vitaria-[\w-]+\.sqlite$/.test(name)).map(name=>{const stat=fs.statSync(path.join(directory,name));return {name,size:stat.size,createdAt:stat.mtime.toISOString()};}).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));return res.json({success:true,data:files});
});
router.post('/admin/backups', authMiddleware, requireRole('admin'), async (req,res) => {
  try{const script=path.join(projectRoot,'scripts','sqlite_backup.js');const {stdout}=await execFileAsync(process.execPath,[script,'backup']);const match=stdout.match(/Backup created: (.+)/);await audit(req,'database.backup.create','database',null,{file:match?.[1]});return json(res,{success:true,message:'Backup berhasil dibuat.',data:{path:match?.[1]||''}},201);}catch(e){return recordError(res,e);}
});
router.post('/admin/backups/restore', authMiddleware, requireRole('admin'), async (req,res) => {
  try{const name=String(req.body.name||'');if(!/^vitaria-[\w-]+\.sqlite$/.test(name)||name.includes('..'))return json(res,{success:false,message:'Nama file backup tidak valid.'},400);if(req.body.confirmation!=='RESTORE')return json(res,{success:false,message:'Ketik RESTORE untuk mengonfirmasi pemulihan database.'},400);const script=path.join(projectRoot,'scripts','sqlite_backup.js'),backupPath=path.join(projectRoot,'backups',name);if(!fs.existsSync(backupPath))return json(res,{success:false,message:'File backup tidak ditemukan.'},404);const {stdout}=await execFileAsync(process.execPath,[script,'restore','--backup',backupPath,'--yes']);await audit(req,'database.backup.restore','database',null,{file:name});return json(res,{success:true,message:'Restore berhasil; server perlu dimulai ulang agar koneksi aktif memakai database hasil pemulihan.',data:{output:stdout,restartRequired:true}});}catch(e){return recordError(res,e);}
});
router.get('/audit-log', authMiddleware, requireRole('admin'), async (req,res) => {const rows=await all(`SELECT a.*,u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 500`);return res.json({success:true,count:rows.length,data:rows.map(x=>({id:x.id,actorId:x.actor_id,actorName:x.actor_name,action:x.action,entityType:x.entity_type,entityId:x.entity_id,details:JSON.parse(x.details||'{}'),ipAddress:x.ip_address,createdAt:x.created_at}))});});
router.get('/reports/backoffice', authMiddleware, requireRole('admin'), async (req,res) => {const inventory=await get('SELECT COUNT(*) AS medicineCount,COALESCE(SUM(stock),0) AS totalStock,COALESCE(SUM(CASE WHEN stock<=min_stock THEN 1 ELSE 0 END),0) AS lowStockCount FROM medicines');const batch=await get("SELECT COUNT(*) AS batchCount,COALESCE(SUM(quantity),0) AS batchStock,COALESCE(SUM(CASE WHEN expires_at IS NOT NULL AND expires_at <= CURRENT_DATE + INTERVAL '90 days' THEN 1 ELSE 0 END),0) AS expiringBatches FROM batches");const purchasing=await get("SELECT COUNT(*) AS purchaseCount,COALESCE(SUM(total),0) AS purchaseTotal FROM purchases WHERE status='received'");const prescriptions=await get("SELECT COUNT(*) AS prescriptionCount,COALESCE(SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END),0) AS pendingPrescriptions FROM prescriptions");const cash=await get("SELECT COUNT(*) AS cashTransactionCount,COALESCE(SUM(CASE WHEN transaction_type='in' THEN amount ELSE -amount END),0) AS netCash FROM cash_transactions");const sales=await get("SELECT (SELECT COUNT(*) FROM sales WHERE status='completed') AS posSaleCount,(SELECT COALESCE(SUM(total),0) FROM sales WHERE status='completed') AS posSaleTotal,(SELECT COALESCE(SUM(refund_amount),0) FROM sale_returns) AS posRefundTotal,(SELECT COUNT(*) FROM orders WHERE payment_status='paid') AS paidOrderCount,(SELECT COALESCE(SUM(grand_total),0) FROM orders WHERE payment_status='paid') AS paidOrderTotal");const supplierDebt=await get("SELECT COALESCE(SUM(GREATEST(0,p.total-COALESCE((SELECT SUM(pp.amount) FROM purchase_payments pp WHERE pp.purchase_id=p.id),0))),0) AS outstanding FROM purchases p WHERE p.status='received'");const purchaseReturns=await get('SELECT COUNT(*) AS returnCount,COALESCE(SUM(refund_amount),0) AS refundTotal FROM purchase_returns');const netPurchases=await get("SELECT COALESCE(SUM(p.total),0)-COALESCE((SELECT SUM(pr.refund_amount) FROM purchase_returns pr),0) AS netPurchaseCost FROM purchases p WHERE p.status='received'");const topSelling=await all("SELECT medicine_name AS name,SUM(quantity) AS quantity,SUM(total_price) AS revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.payment_status='paid' GROUP BY medicine_name ORDER BY quantity DESC LIMIT 10");const expiring=await all("SELECT m.name AS medicineName,b.batch_number AS batchNumber,b.quantity,b.expires_at AS expiryDate FROM batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.expires_at IS NOT NULL AND date(b.expires_at)<=date('now','+90 days') ORDER BY b.expires_at LIMIT 100");return res.json({success:true,data:{inventory,batches:batch,purchases:purchasing,netPurchases,prescriptions,cash,sales,supplierDebt,purchaseReturns,topSelling,expiring}});});

router.get('/users', ...staff, async (req,res) => { const users=(await all('SELECT id,name,email,phone,role,avatar_url,created_at FROM users ORDER BY created_at DESC')).map(userView); return res.json({success:true,count:users.length,data:users}); });
router.put('/users/profile', authMiddleware, async (req,res) => { const {name,phone,avatarUrl}=req.body; if(avatarUrl!==undefined && !roles.staff.includes(req.user.role))return json(res,{success:false,message:'Tidak diizinkan mengubah avatar.'},403); const r=await run('UPDATE users SET name=COALESCE(?,name),phone=COALESCE(?,phone),avatar_url=COALESCE(?,avatar_url),updated_at=datetime(\'now\') WHERE id=?',name?.trim()||null,phone?.trim()||null,avatarUrl||null,req.user.id); const user=await get('SELECT * FROM users WHERE id=?',req.user.id); return json(res,{success:r.rowCount>0,message:'Profil berhasil diperbarui.',user:user&&userView(user)},r.rowCount?200:404); });

app.use('/api', router);
app.use(router);
export default app;
