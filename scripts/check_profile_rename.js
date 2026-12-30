import { db } from '../server/db.js';
const ids = ['test-owner-raihan', 'test-staff-dahayu', 'test-pharmacist-vitaria'];
const emails = ['owner@gmail.com', 'staff@gmail.com'];
console.log('accounts:', JSON.stringify(db.prepare(`SELECT id,name,email,role FROM users WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids), null, 2));
console.log('target email conflicts:', JSON.stringify(db.prepare(`SELECT id,name,email,role FROM users WHERE lower(email) IN (${emails.map(() => '?').join(',')})`).all(...emails), null, 2));
