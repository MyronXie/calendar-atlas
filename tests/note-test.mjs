import assert from 'node:assert/strict';import {details} from '../lib/core.js';
let r=details({summary:'[组别]活动',location:'主场馆(一号厅)',description:'Partner：甲（同事乙） 乙；丙\nPlace：餐厅(一号分店)；公园\n未标注地点\n4月3日 Day2 博物馆\n【补充】Place：展馆\nPartner：丁【其他】\nPlaces：旧标签不再提取'});assert.deepEqual(r.partners,['甲','乙','丙']);assert.deepEqual(r.places,['主场馆(一号厅)','餐厅(一号分店)','公园']);assert.ok(r.note.includes('同事乙'));assert.ok(r.note.includes('未标注地点'));assert.equal(r.title,'[组别]活动');r=details({description:'Partner: Alice Bob;甲&乙等三人 ...\nPlace: Museum of Art; Day2 Cafe; 四月咖啡馆\nPlace：甲店（分店(一层)） 乙店\nPlace：被忽略【备注】'});assert.deepEqual(r.partners,['Alice','Bob','甲','乙']);assert.deepEqual(r.places,['Museum of Art','Day2 Cafe','四月咖啡馆','甲店（分店(一层)）','乙店']);r=details({description:'Partner：甲\n乙\nPlace：公园\n博物馆'});assert.deepEqual(r.partners,['甲']);assert.deepEqual(r.places,['公园']);
r=details({description:'Place：金匠寿司(世博源店) (两个人的补充说明) ；另一家（人民 广场、二层）\nPlace：(独立说明) 寿司店（静安店） （末尾说明）\nPartner：甲(不计入乙)；丙'});assert.deepEqual(r.places,['金匠寿司(世博源店)','另一家（人民 广场、二层）','寿司店（静安店）']);assert.deepEqual(r.partners,['甲','丙']);assert(r.note.includes('两个人的补充说明'));console.log('Attached Place branches preserved; standalone parentheses ignored; raw notes preserved: passed');

r = details({
 location: '主场馆；分馆',
 description: 'Place："Record Shop" Vinyl & 「Museum of Art」 展馆\nPlace：Museum of Art；"Cafe"（分店）\nPlace："AQUA CiTY Odaiba AKB48剧场"；公园',
});
assert.deepEqual(r.places, [
 '主场馆；分馆', 'Record Shop', 'Vinyl', 'Museum of Art', '展馆',
 'Cafe（分店）', 'AQUA CiTY Odaiba AKB48剧场', '公园',
]);

r = details({description:'Place：가게 "테스트 상점"\nPlace：가게2 “中文 店” 「韩文 店」'});
assert.deepEqual(r.places, ['가게', '테스트 상점', '가게2', '中文 店', '韩文 店']);
