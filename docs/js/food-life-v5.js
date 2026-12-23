import { heldDish,dishKey } from './menus.js';
export const HELD_MEAL_KEY='ratchaburi-v5-paid-meal';
export function restoreHeldMeal(storage){
  try{const id=storage?.getItem(HELD_MEAL_KEY);return typeof id==='string'&&id.startsWith('f:')&&heldDish(id)?id:'';}catch{return '';}
}
export function persistHeldMeal(storage,item){
  try{if(typeof item==='string'&&item.startsWith('f:')&&heldDish(item))storage?.setItem(HELD_MEAL_KEY,item);else storage?.removeItem(HELD_MEAL_KEY);}catch{}
}
export function nutritionForDish(dish){
  if(!dish)return null;
  if(dish.shape==='drink')return {kind:'drink',food:dish.id==='soy'?10:3,water:dish.id==='water'?34:26};
  if(dish.shape==='soup')return {kind:'eat',food:32,water:11};
  if(dish.shape==='rice'||dish.shape==='basil')return {kind:'eat',food:36,water:5};
  if(dish.shape==='ice')return {kind:'eat',food:10,water:18};
  if(dish.shape==='fruit')return {kind:'eat',food:17,water:12};
  return {kind:'eat',food:dish.shape==='skewer'?17:20,water:2};
}
export function buyDish(life,held,item){
  if(heldDish(held))return {ok:false,reason:'already-held'};
  if(!item||!Number.isFinite(item.price)||item.price<0||heldDish(dishKey(item))!==item)return {ok:false,reason:'invalid'};
  const satang=Math.round(item.price*100);
  if(!life.spendSatang(satang))return {ok:false,reason:'insufficient'};
  return {ok:true,held:dishKey(item),satang};
}
