// The item key travels in the existing held field (limited to 16 characters).
const dish = (id, label, detail, price, shape) => ({ id, label, detail, price, shape });
const foods = {
  basil: dish('basil','ข้าวกะเพราไข่ดาว','ผัดกะเพราร้อน ๆ โปะไข่ดาวกรอบ',45,'basil'),
  friedrice: dish('friedrice','ข้าวผัดหมู','ข้าวผัดไข่กับหมูและต้นหอม',45,'rice'),
  omelet: dish('omelet','ข้าวไข่เจียว','ไข่เจียวฟู ๆ บนข้าวสวย',35,'rice'),
  redpork: dish('redpork','ข้าวหมูแดง','ข้าวหมูแดงราดน้ำหมูแดง',45,'basil'),
  noodles: dish('noodles','ก๋วยเตี๋ยวน้ำ','น้ำซุปร้อน ๆ กับเส้นและต้นหอม',40,'soup'),
  wonton: dish('wonton','บะหมี่เกี๊ยว','บะหมี่ไข่ เกี๊ยวหมู และผักลวก',30,'soup'),
  duck: dish('duck','ก๋วยเตี๋ยวเป็ด','น้ำซุปเป็ดพะโล้หอมเครื่องเทศ',50,'soup'),
  padthai: dish('padthai','ผัดไทย','เส้นผัดน้ำมะขามกับถั่วลิสง',45,'rice'),
  oysters: dish('oysters','หอยทอด','หอยทอดกรอบกับถั่วงอก',50,'rice'),
  fruit: dish('fruit','ผลไม้สด','ผลไม้หั่นพร้อมกิน',20,'fruit'),
  mango: dish('mango','มะม่วงน้ำปลาหวาน','มะม่วงเปรี้ยวกับน้ำปลาหวาน',30,'fruit'),
  water: dish('water','น้ำดื่มเย็น','น้ำดื่มสะอาดเย็น ๆ',8,'drink'),
  oliang: dish('oliang','โอเลี้ยง','กาแฟดำเย็นแบบร้านโบราณ',20,'drink'),
  tea: dish('tea','ชาเย็น','ชานมไทยหวานเย็น',25,'drink'),
  soy: dish('soy','น้ำเต้าหู้','น้ำเต้าหู้อุ่น ๆ พร้อมเครื่อง',15,'drink'),
  toast: dish('toast','ปังปิ้งเนยนม','ปังปิ้งกรอบ โรยนมและน้ำตาล',20,'sweet'),
  patongko: dish('patongko','ปาท่องโก๋','ทอดใหม่ จิ้มนมได้',15,'sweet'),
  coconut: dish('coconut','ขนมครก','ขนมครกกะทิร้อนจากเตา',20,'sweet'),
  banana: dish('banana','กล้วยทอด','กล้วยชุบแป้งทอดสด',20,'sweet'),
  snack: dish('snack','ข้าวเกรียบว่าว','ข้าวเกรียบแผ่นบางกรอบ',15,'sweet'),
  sweets: dish('sweets','ขนมไทยรวม','ขนมสีสดจากตลาดโคยกี๊',30,'sweet'),
  ice: dish('ice','น้ำแข็งไสน้ำแดง','น้ำแข็งไสราดน้ำแดงและนมข้น',25,'ice'),
  meatball: dish('meatball','ลูกชิ้นปิ้ง','ลูกชิ้นร้อน ๆ กับน้ำจิ้ม',5,'skewer'),
  squid: dish('squid','หมึกบด','หมึกบดปิ้งหอม ๆ',25,'skewer'),
  tokyo: dish('tokyo','ขนมโตเกียว','แป้งบางห่อไส้หวาน',20,'sweet'),
};
const menus = {
  restaurant:['basil','friedrice','omelet','tea'],
  rice:['redpork','friedrice','omelet'],
  noodle:['noodles','wonton','duck'],
  drink:['oliang','tea','toast'],
  coffee:['oliang','tea','toast'],
  dessert:['sweets','coconut','banana'],
  skewer:['meatball','tokyo','squid'],
  shaved_ice:['ice','sweets'],
  fruit:['fruit','mango'],
  padthai:['padthai','oysters'],
  soymilk:['soy','patongko'],
  snamya:['basil','noodles','meatball','tea'],
  snack:['coconut','banana','snack'],
  sweetsOnly:['sweets','coconut'],
  noodleFront:['noodles','wonton'],
  eggNoodle:['wonton','noodles'],
  duckNoodle:['duck','noodles'],
  tokyoSquid:['tokyo','squid'],
  meatballOnly:['meatball'],
  khanomFront:['coconut','banana','tea'],
  shavedFront:['ice'],
  cracker:['snack'],
};
const legacyFood = { noodle:'noodles', drink:'oliang', sweets:'sweets', skewer:'meatball', shaved_ice:'ice', snack:'snack' };
const vendorMenus = {
  snamya_charsiu:'rice', snamya_padthai:'padthai', snamya_fruit:'fruit',
  snamya_ducknoodle:'duckNoodle', snamya_soymilk:'soymilk',
  thai_sweets:'sweetsOnly', retro_toys:'cracker', toast_oliang:'coffee', egg_noodle:'eggNoodle', tokyo_squid:'tokyoSquid',
  house_noodle_jam:'noodleFront', house_bamee_ama:'eggNoodle', house_khanomkrok_boon:'khanomFront',
  house_meatball_kham:'meatballOnly', house_shavedice_sri:'shavedFront',
};
export function heldDish(held) {
  if (typeof held !== 'string') return null;
  const id = held.startsWith('f:') ? held.slice(2) : legacyFood[held];
  return Object.hasOwn(foods, id) ? foods[id] : null;
}
export const dishKey = (item) => 'f:' + item.id;
export function menuFor(stall) {
  if (Array.isArray(stall.menu)) return stall.menu.map(item => typeof item === 'string' ? foods[item] : item).filter(Boolean);
  const options = menus[stall.menuId || vendorMenus[stall.id] || (stall.foodType === 'sweets' ? 'dessert' : stall.foodType)];
  return options ? [...options, ...(options.includes('water') ? [] : ['water'])].map(key => foods[key]) : [];
}
export function diningSeat(tables, x, z, max = 0.85) {
  let nearest = null;
  for (const table of tables || []) {
    const d = Math.hypot(x - table.seatX, z - table.seatZ);
    if (d < max) { nearest = table; max = d; }
  }
  return nearest;
}
