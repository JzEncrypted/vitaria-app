import { db } from '../server/db.js';
const emails = ['raihan.owner@gmail.com', 'admin@gmail.com', 'dahayu@gmail.com', 'customer@gmail.com', 'ttk@gmail.com', 'pharmacist@gmail.com', 'cashier@gmail.com'];
const placeholders = emails.map(() => '?').join(',');
console.log(JSON.stringify(db.prepare(`SELECT id,name,email,role FROM users WHERE lower(email) IN (${placeholders})`).all(...emails), null, 2));
