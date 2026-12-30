import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import app from '../server/app.js';
import { db } from '../server/db.js';

const server=app.listen(0);
const baseUrl=`http://127.0.0.1:${server.address().port}/api`;
const secret=process.env.JWT_SECRET;
const token=jwt.sign({id:'stocktake-test-staff',name:'Stocktake test',role:'staff'},secret,{expiresIn:'5m'});
const post=(path,body)=>fetch(`${baseUrl}${path}`,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify(body)});

test('stocktake requires reasons for discrepancies and atomically adjusts stock with ledger',async()=>{
 const suffix=Date.now(),userId='stocktake-test-staff',medicineId=`stocktake-med-${suffix}`;
 db.prepare('INSERT INTO users (id,name,email,role) VALUES (?,?,?,?)').run(userId,'Stocktake tester',`stocktake-${suffix}@test.local`,'staff');
 db.prepare('INSERT INTO medicines (id,name,price,stock) VALUES (?,?,?,?)').run(medicineId,'Stocktake medicine',100,10);
 let stocktakeId,batchStocktakeId,batchId;
 try{
  batchId=`stocktake-batch-${suffix}`;db.prepare('INSERT INTO batches (id,medicine_id,batch_number,quantity,expires_at) VALUES (?,?,?,?,?)').run(batchId,medicineId,`B-${suffix}`,6,'2027-12-31');
  let response=await post('/stocktakes',{items:[{medicineId,countedQuantity:8}]});assert.equal(response.status,400);
  response=await post('/stocktakes',{notes:'physical count',items:[{medicineId,countedQuantity:8,reason:'Two damaged'}]});assert.equal(response.status,201);
  const payload=await response.json();stocktakeId=payload.data.id;assert.equal(payload.data.items[0].difference,-2);
  assert.equal(db.prepare('SELECT stock FROM medicines WHERE id=?').get(medicineId).stock,8);
  response=await post('/stocktakes',{items:[{medicineId,batchId,countedQuantity:5,reason:'Recount'}]});assert.equal(response.status,201);batchStocktakeId=(await response.json()).data.id;
  assert.equal(db.prepare('SELECT quantity FROM batches WHERE id=?').get(batchId).quantity,5);
  assert.equal(db.prepare('SELECT stock FROM medicines WHERE id=?').get(medicineId).stock,7);
  const disposal=await post('/inventory/disposals',{medicineId,batchId,quantity:1,disposition:'damaged',reason:'Leaking package'});assert.equal(disposal.status,201);
  assert.equal(db.prepare('SELECT quantity FROM batches WHERE id=?').get(batchId).quantity,4);
  assert.equal(db.prepare('SELECT stock FROM medicines WHERE id=?').get(medicineId).stock,6);
  const movement=db.prepare("SELECT movement_type,quantity,reference_type,reference_id FROM stock_movements WHERE reference_type='stocktake' AND reference_id=?").get(stocktakeId);
  assert.deepEqual(movement,{movement_type:'out',quantity:2,reference_type:'stocktake',reference_id:stocktakeId});
  response=await fetch(`${baseUrl}/stocktakes`,{headers:{authorization:`Bearer ${token}`}});assert.equal(response.status,200);assert.equal((await response.json()).data[0].items.length,1);
 }finally{
  if(stocktakeId){db.prepare("DELETE FROM stock_movements WHERE reference_type='stocktake' AND reference_id IN (?,?)").run(stocktakeId,batchStocktakeId);db.prepare('DELETE FROM stocktakes WHERE id IN (?,?)').run(stocktakeId,batchStocktakeId);}
  db.prepare('DELETE FROM stock_movements WHERE medicine_id=?').run(medicineId);db.prepare('DELETE FROM inventory_disposals WHERE medicine_id=?').run(medicineId);db.prepare('DELETE FROM batches WHERE id=?').run(batchId);db.prepare('DELETE FROM medicines WHERE id=?').run(medicineId);db.prepare('DELETE FROM users WHERE id=?').run(userId);server.close();
 }
});
