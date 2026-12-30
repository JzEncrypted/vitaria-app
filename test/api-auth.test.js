import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import app from '../server/app.js';
import { db } from '../server/db.js';

const server = app.listen(0);
const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
const createdUserIds = [];
const createdMedicineIds = [];
const createdSessionIds = [];
const testSecret = process.env.JWT_SECRET;

const post = (path, body, token) => fetch(`${baseUrl}${path}`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  },
  body: JSON.stringify(body),
});

test('public registration always creates customer and staff operations require authorization', async () => {
  const email = `api-test-${Date.now()}@example.test`;
  try {
    const registration = await post('/auth/register', {
      name: 'API Auth Test', email, password: 'StrongPass123!', role: 'admin',
    });
    const registrationBody = await registration.json();
    assert.equal(registration.status, 201);
    assert.equal(registrationBody.user.role, 'customer');
    assert.ok(registrationBody.token);
    createdUserIds.push(registrationBody.user.id);

    const unauthorized = await fetch(`${baseUrl}/suppliers`);
    assert.equal(unauthorized.status, 401);

    const forbidden = await fetch(`${baseUrl}/suppliers`, {
      headers: { authorization: `Bearer ${registrationBody.token}` },
    });
    assert.equal(forbidden.status, 403);

    const publicRole = await post('/admin/users', {
      name: 'Privilege Test', email: `priv-${Date.now()}@example.test`, password: 'StrongPass123!', role: 'owner',
    }, registrationBody.token);
    assert.equal(publicRole.status, 403);
  } finally {
    for (const userId of createdUserIds.splice(0)) {
      db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    }
  }
});

test('cashier session opens, records transactions, closes with reconciliation, and prevents invalid lifecycle changes', async () => {
  const suffix = Date.now();
  const userId = `cash-test-${suffix}`;
  const email = `cash-test-${suffix}@example.test`;
  const passwordHash = bcrypt.hashSync('StrongPass123!', 4);
  const token = jwt.sign({ id: userId, name: 'Cash Test', email, role: 'cashier' }, testSecret, { expiresIn: '5m' });
  let sessionId;
  try {
    db.prepare('INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)')
      .run(userId, 'Cash Test', email, passwordHash, 'cashier');

    const open = await post('/cash-sessions/open', { openingFloat: 100000 }, token);
    const openBody = await open.json();
    assert.equal(open.status, 201);
    sessionId = openBody.data.id;
    createdSessionIds.push(sessionId);
    assert.equal(openBody.data.expectedCash, 100000);

    const duplicateOpen = await post('/cash-sessions/open', { openingFloat: 0 }, token);
    assert.equal(duplicateOpen.status, 409);

    const cashIn = await post('/cash-sessions/transactions', { type: 'in', amount: 25000, description: 'Kas test' }, token);
    assert.equal(cashIn.status, 201);

    const cashOut = await post('/cash-sessions/transactions', { type: 'out', amount: 5000, description: 'Kembalian test' }, token);
    assert.equal(cashOut.status, 201);

    const sessions = await fetch(`${baseUrl}/cash-sessions`, { headers: { authorization: `Bearer ${token}` } });
    const sessionsBody = await sessions.json();
    assert.equal(sessions.status, 200);
    assert.equal(sessionsBody.openSession.expectedCash, 120000);
    assert.equal(sessionsBody.openSession.transactionCount, 2);

    const close = await post(`/cash-sessions/${sessionId}/close`, { closingCount: 119000 }, token);
    const closeBody = await close.json();
    assert.equal(close.status, 200);
    assert.equal(closeBody.data.status, 'closed');
    assert.equal(closeBody.data.expectedCash, 120000);
    assert.equal(closeBody.data.difference, -1000);

    const afterClose = await post('/cash-sessions/transactions', { type: 'in', amount: 1 }, token);
    assert.equal(afterClose.status, 409);
  } finally {
    if (sessionId) db.prepare('DELETE FROM cash_sessions WHERE id = ?').run(sessionId);
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  }
});

test('checkout requires authentication and prescription checkout creates a review record', async () => {
  const anonymous = await post('/orders/checkout', { items: [{ medicineId: 'none', quantity: 1 }] });
  assert.equal(anonymous.status, 401);

  const suffix = Date.now();
  const userId = `checkout-test-${suffix}`;
  const email = `checkout-test-${suffix}@example.test`;
  const token = jwt.sign({ id: userId, name: 'Checkout Test', email, role: 'customer' }, testSecret, { expiresIn: '5m' });
  const medicineId = `med-test-${suffix}`;
  let orderId;
  try {
    db.prepare('INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)')
      .run(userId, 'Checkout Test', email, bcrypt.hashSync('StrongPass123!', 4), 'customer');
    db.prepare('INSERT INTO medicines (id,name,price,stock,requires_prescription) VALUES (?,?,?,?,?)')
      .run(medicineId, 'Test prescription medicine', 3000, 5, 1);
    createdMedicineIds.push(medicineId);

    const invalidPayment = await post('/orders/checkout', {
      items: [{ medicineId, quantity: 1 }], paymentMethod: 'not-a-payment', prescriptionUrl: 'https://example.test/rx.png',
    }, token);
    assert.equal(invalidPayment.status, 400);

    const checkout = await post('/orders/checkout', {
      items: [{ medicineId, quantity: 2 }], paymentMethod: 'cash_on_delivery', deliveryMethod: 'pickup',
      prescriptionUrl: 'https://example.test/rx.png',
    }, token);
    const checkoutBody = await checkout.json();
    assert.equal(checkout.status, 201, JSON.stringify(checkoutBody));
    orderId = checkoutBody.data.id;
    assert.equal(db.prepare('SELECT customer_id FROM orders WHERE id = ?').get(orderId).customer_id, userId);
    assert.equal(db.prepare('SELECT order_id,customer_id,status FROM prescriptions WHERE order_id = ?').get(orderId).status, 'pending');
    assert.equal(db.prepare('SELECT stock FROM medicines WHERE id = ?').get(medicineId).stock, 3);
  } finally {
    if (orderId) db.prepare('DELETE FROM orders WHERE id = ?').run(orderId);
    db.prepare('DELETE FROM medicines WHERE id = ?').run(medicineId);
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  }
});

test('admin category management enforces authorization and prevents deleting categories in use', async () => {
  const suffix = Date.now();
  const adminId = `category-admin-${suffix}`;
  const customerId = `category-customer-${suffix}`;
  const categoryId = `cat-test-${suffix}`;
  const medicineId = `med-category-${suffix}`;
  let savedCategoryId = categoryId;
  const adminToken = jwt.sign({ id: adminId, name: 'Category Admin', role: 'admin' }, testSecret, { expiresIn: '5m' });
  const customerToken = jwt.sign({ id: customerId, name: 'Category Customer', role: 'customer' }, testSecret, { expiresIn: '5m' });
  try {
    db.prepare('INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)').run(adminId, 'Category Admin', `catadmin-${suffix}@test.local`, bcrypt.hashSync('StrongPass123!',4), 'admin');
    db.prepare('INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)').run(customerId, 'Category Customer', `catcustomer-${suffix}@test.local`, bcrypt.hashSync('StrongPass123!',4), 'customer');
    const forbidden = await post('/categories', { name: `No Access ${suffix}` }, customerToken);
    assert.equal(forbidden.status, 403);
    const created = await post('/categories', { name: `Category ${suffix}`, description: 'API test' }, adminToken);
    assert.equal(created.status, 201);
    savedCategoryId = (await created.json()).data.id;
    db.prepare('INSERT INTO medicines (id,name,category,price,stock) VALUES (?,?,?,?,?)').run(medicineId, 'Category Test Medicine', `Category ${suffix}`, 100, 0);
    const inUseDelete = await fetch(`${baseUrl}/categories/${encodeURIComponent(savedCategoryId)}`, { method: 'DELETE', headers: { authorization: `Bearer ${adminToken}` } });
    assert.equal(inUseDelete.status, 409);
    db.prepare('DELETE FROM medicines WHERE id=?').run(medicineId);
    const removed = await fetch(`${baseUrl}/categories/${encodeURIComponent(savedCategoryId)}`, { method: 'DELETE', headers: { authorization: `Bearer ${adminToken}` } });
    assert.equal(removed.status, 200);
  } finally {
    db.prepare('DELETE FROM medicines WHERE id=?').run(medicineId);
    db.prepare('DELETE FROM categories WHERE id=?').run(savedCategoryId);
    db.prepare('DELETE FROM users WHERE id IN (?,?)').run(adminId, customerId);
  }
});

test('POS sales require staff authorization and atomically record sale, items, and stock deduction', async () => {
  const suffix = Date.now();
  const staffId = `pos-staff-${suffix}`;
  const customerId = `pos-customer-${suffix}`;
  const medicineId = `pos-medicine-${suffix}`;
  const staffToken = jwt.sign({ id: staffId, name: 'POS Staff', role: 'cashier' }, testSecret, { expiresIn: '5m' });
  const customerToken = jwt.sign({ id: customerId, name: 'POS Customer', role: 'customer' }, testSecret, { expiresIn: '5m' });
  let saleId = null;
  try {
    db.prepare('INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)').run(staffId, 'POS Staff', `pos-staff-${suffix}@test.local`, bcrypt.hashSync('StrongPass123!', 4), 'cashier');
    db.prepare('INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)').run(customerId, 'POS Customer', `pos-customer-${suffix}@test.local`, bcrypt.hashSync('StrongPass123!', 4), 'customer');
    db.prepare('INSERT INTO medicines (id,name,price,stock,min_stock,requires_prescription) VALUES (?,?,?,?,?,?)').run(medicineId, 'POS Test Medicine', 2500, 7, 1, 0);
    const body = { items: [{ medicineId, quantity: 2 }], paymentMethod: 'qris', discount: 500 };
    const forbidden = await post('/pos/sales', body, customerToken);
    assert.equal(forbidden.status, 403);
    const invalidDiscount = await post('/pos/sales', { ...body, discount: -1 }, staffToken);
    assert.equal(invalidDiscount.status, 400);
    const response = await post('/pos/sales', body, staffToken);
    const payload = await response.json();
    assert.equal(response.status, 201, payload.message);
    saleId = payload.data.id;
    assert.equal(payload.data.total, 4500);
    assert.equal(db.prepare('SELECT stock FROM medicines WHERE id=?').get(medicineId).stock, 5);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM sale_items WHERE sale_id=?').get(saleId).count, 1);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM stock_movements WHERE reference_type=? AND reference_id=?').get('sale', saleId).count, 1);
  } finally {
    if (saleId) {
      db.prepare('DELETE FROM stock_movements WHERE reference_type=? AND reference_id=?').run('sale', saleId);
      db.prepare('DELETE FROM sales WHERE id=?').run(saleId);
    }
    db.prepare('DELETE FROM medicines WHERE id=?').run(medicineId);
    db.prepare('DELETE FROM users WHERE id IN (?,?)').run(staffId, customerId);
  }
});

test('purchase payments and purchase returns enforce outstanding balance and quantities', async () => {
  const suffix=Date.now(),staffId=`purchase-staff-${suffix}`,medicineId=`purchase-med-${suffix}`,supplierId=`purchase-supplier-${suffix}`;
  const token=jwt.sign({id:staffId,name:'Purchasing Staff',role:'staff'},testSecret,{expiresIn:'5m'});
  let purchaseId=null;
  try{
    db.prepare('INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)').run(staffId,'Purchasing Staff',`purchaser-${suffix}@test.local`,bcrypt.hashSync('StrongPass123!',4),'staff');
    db.prepare('INSERT INTO suppliers (id,name) VALUES (?,?)').run(supplierId,`Supplier ${suffix}`);
    db.prepare('INSERT INTO medicines (id,name,price,stock) VALUES (?,?,?,?)').run(medicineId,'Purchase return medicine',100,0);
    const purchase=await post('/purchases',{supplierId,items:[{medicineId,batchNumber:`B-${suffix}`,quantity:5,unitCost:20}]},token);
    const purchasePayload=await purchase.json();assert.equal(purchase.status,201,JSON.stringify(purchasePayload));purchaseId=purchasePayload.data.id;
    let account=await fetch(`${baseUrl}/purchases/${purchaseId}/account`,{headers:{authorization:`Bearer ${token}`}});assert.equal((await account.json()).data.balance,100);
    const pay=await post(`/purchases/${purchaseId}/payments`,{amount:60,paymentMethod:'bank_transfer'},token);assert.equal(pay.status,201);
    const overpay=await post(`/purchases/${purchaseId}/payments`,{amount:41},token);assert.equal(overpay.status,400);
    const purchaseRow=db.prepare('SELECT id FROM purchase_items WHERE purchase_id=?').get(purchaseId);
    const ret=await post(`/purchases/${purchaseId}/returns`,{purchaseItemId:purchaseRow.id,quantity:2,reason:'Kemasan rusak'},token);assert.equal(ret.status,201);
    const overReturn=await post(`/purchases/${purchaseId}/returns`,{purchaseItemId:purchaseRow.id,quantity:4,reason:'Jumlah berlebih'},token);assert.equal(overReturn.status,409);
    assert.equal(db.prepare('SELECT stock FROM medicines WHERE id=?').get(medicineId).stock,3);
  }finally{
    if(purchaseId){db.prepare('DELETE FROM stock_movements WHERE reference_type=? AND reference_id IN (SELECT id FROM purchase_returns WHERE purchase_id=?)').run('purchase_return',purchaseId);db.prepare('DELETE FROM purchase_returns WHERE purchase_id=?').run(purchaseId);db.prepare('DELETE FROM purchases WHERE id=?').run(purchaseId);}
    db.prepare('DELETE FROM medicines WHERE id=?').run(medicineId);db.prepare('DELETE FROM suppliers WHERE id=?').run(supplierId);db.prepare('DELETE FROM users WHERE id=?').run(staffId);
  }
});

test('admin can update an existing user name, phone, and role', async () => {
  const suffix=Date.now(),adminId=`user-edit-admin-${suffix}`,targetId=`user-edit-target-${suffix}`;
  const token=jwt.sign({id:adminId,name:'Edit Admin',role:'owner'},testSecret,{expiresIn:'5m'});
  try{
    db.prepare('INSERT INTO users (id,name,email,role) VALUES (?,?,?,?)').run(adminId,'Edit Admin',`edit-admin-${suffix}@test.local`,'owner');
    db.prepare('INSERT INTO users (id,name,email,role) VALUES (?,?,?,?)').run(targetId,'Before Edit',`edit-target-${suffix}@test.local`,'customer');
    const response=await fetch(`${baseUrl}/admin/users/${targetId}`,{method:'PATCH',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify({name:'After Edit',phone:'08123456789',role:'staff'})});
    assert.equal(response.status,200);const payload=await response.json();assert.equal(payload.data.name,'After Edit');assert.equal(payload.data.phone,'08123456789');assert.equal(payload.data.role,'staff');
    const stored=db.prepare('SELECT name,phone,role FROM users WHERE id=?').get(targetId);assert.deepEqual(stored,{name:'After Edit',phone:'08123456789',role:'staff'});
  }finally{db.prepare('DELETE FROM users WHERE id IN (?,?)').run(adminId,targetId);}
});

test('Google auth route is not registered', async () => {
  const response = await post('/auth/google', {});
  assert.equal(response.status, 404);
});

test.after(() => server.close());
