import { db } from '../server/db.js';

// One-time cleanup for records produced by the earlier API test run, after a safety backup.
// Restrict every delete to explicit generated ID/email/invoice prefixes.
const summary = db.transaction(() => {
  const testUserIds = db.prepare("SELECT id FROM users WHERE id LIKE 'purchase-staff-%' OR id='stocktake-test-staff'").all().map((row) => row.id);
  const purchaseIds = db.prepare("SELECT id FROM purchases WHERE invoice_number LIKE 'PO-179630%'").all().map((row) => row.id);
  for (const purchaseId of purchaseIds) {
    const returnIds = db.prepare('SELECT id FROM purchase_returns WHERE purchase_id=?').all(purchaseId).map((row) => row.id);
    const references = [purchaseId, ...returnIds];
    for (const referenceId of references) db.prepare('DELETE FROM stock_movements WHERE reference_id=?').run(referenceId);
    db.prepare('DELETE FROM purchase_returns WHERE purchase_id=?').run(purchaseId);
    db.prepare('DELETE FROM purchase_payments WHERE purchase_id=?').run(purchaseId);
    db.prepare('DELETE FROM purchases WHERE id=?').run(purchaseId);
  }
  const testMedicineIds = db.prepare("SELECT id FROM medicines WHERE id LIKE 'purchase-med-%' OR id LIKE 'stocktake-med-%'").all().map((row) => row.id);
  const testStocktakes = db.prepare("SELECT id FROM stocktakes WHERE actor_id='stocktake-test-staff'").all().map((row) => row.id);
  for (const stocktakeId of testStocktakes) db.prepare('DELETE FROM stock_movements WHERE reference_type=? AND reference_id=?').run('stocktake', stocktakeId);
  db.prepare("DELETE FROM stocktakes WHERE actor_id='stocktake-test-staff'").run();
  for (const medicineId of testMedicineIds) {
    db.prepare('DELETE FROM stock_movements WHERE medicine_id=?').run(medicineId);
    db.prepare('DELETE FROM inventory_disposals WHERE medicine_id=?').run(medicineId);
    db.prepare('DELETE FROM batches WHERE medicine_id=?').run(medicineId);
    db.prepare('DELETE FROM medicines WHERE id=?').run(medicineId);
  }
  for (const userId of testUserIds) db.prepare('DELETE FROM users WHERE id=?').run(userId);
  return { removedPurchases: purchaseIds.length, removedTestMedicines: testMedicineIds.length, removedStocktakes: testStocktakes.length, removedTestUsers: testUserIds };
})();
console.log(JSON.stringify(summary));
