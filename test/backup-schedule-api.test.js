import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import app from '../server/app.js';
import { db } from '../server/db.js';

const server = app.listen(0);
const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
const secret = process.env.JWT_SECRET;
const tokenFor = (role) => jwt.sign({ id: `schedule-${role}`, name: 'Schedule test', role }, secret, { expiresIn: '5m' });

test('backup schedule API is admin-only, validates time and persists settings', async () => {
  const admin = jwt.sign({ id: 'schedule-test-owner', name: 'Schedule test', role: 'owner' }, secret, { expiresIn: '5m' });
  const cashier = jwt.sign({ id: 'schedule-test-cashier', name: 'Schedule test', role: 'cashier' }, secret, { expiresIn: '5m' });
  db.prepare('INSERT INTO users (id,name,email,role) VALUES (?,?,?,?)').run('schedule-test-owner','Schedule test owner','schedule-owner@test.local','owner');
  try {
    const unauthorized = await fetch(`${baseUrl}/admin/backups/schedule`);
    assert.equal(unauthorized.status, 401);
    const forbidden = await fetch(`${baseUrl}/admin/backups/schedule`, { headers: { authorization: `Bearer ${cashier}` } });
    assert.equal(forbidden.status, 403);
    const invalid = await fetch(`${baseUrl}/admin/backups/schedule`, { method: 'PUT', headers: { authorization: `Bearer ${admin}`, 'content-type': 'application/json' }, body: JSON.stringify({ enabled: true, timeOfDay: '25:88' }) });
    assert.equal(invalid.status, 400);
    const saved = await fetch(`${baseUrl}/admin/backups/schedule`, { method: 'PUT', headers: { authorization: `Bearer ${admin}`, 'content-type': 'application/json' }, body: JSON.stringify({ enabled: true, timeOfDay: '03:15' }) });
    assert.equal(saved.status, 200);
    const payload = await saved.json();
    assert.deepEqual(payload.data, { enabled: true, timeOfDay: '03:15' });
    const current = await fetch(`${baseUrl}/admin/backups/schedule`, { headers: { authorization: `Bearer ${admin}` } });
    assert.equal((await current.json()).data.timeOfDay, '03:15');
  } finally {
    db.prepare("UPDATE backup_schedule SET enabled=0,time_of_day='02:00',last_run_date=NULL,last_run_at=NULL,last_error=NULL WHERE id=1").run();
    db.prepare('DELETE FROM users WHERE id=?').run('schedule-test-owner');
    server.close();
  }
});
