// ตัวเลือกการต่อ MySQL ที่ทุกจุดใช้ร่วมกัน (server, seed, test)
// MySQL 8 ส่งรหัสผ่านโดยเข้ารหัสด้วยกุญแจของ server ซึ่ง mysql2 ไม่ยอมขอกุญแจถ้าไม่ได้ต่อผ่าน TLS (กันคนกลางสลับกุญแจ)
// ต่อในเครื่องเดียวกันไม่มีเครือข่ายให้ดักจึงอนุญาต ส่วนเครื่องอื่นยังห้ามเหมือนเดิม: ให้ตั้ง TLS แทน
const LOCAL = ['localhost', '127.0.0.1', '[::1]']
const DEFAULT_URL = 'mysql://root@localhost:3306/branch_logistics'

const dbOptions = (uri = process.env.DATABASE_URL || DEFAULT_URL) => ({
    uri,
    allowPublicKeyRetrieval: LOCAL.includes(new URL(uri).hostname),
})

module.exports = { dbOptions }
