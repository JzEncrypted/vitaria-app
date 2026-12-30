import { db } from '../server/db.js';
const ids = ['test-owner-raihan', 'test-admin-vitaria', 'test-staff-dahayu', 'test-customer-vitaria', 'test-ttk-vitaria', 'test-pharmacist-vitaria', 'test-cashier-vitaria'];
const users = db.prepare(`SELECT id,name,email,role FROM users WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY role`).all(...ids);
console.log(JSON.stringify(users, null, 2));
