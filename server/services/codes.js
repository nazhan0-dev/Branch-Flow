const { randomBytes } = require('crypto')

// รหัสที่คนอ่านง่าย สร้างจาก id
const requestCode = (id) => `RQ-${2000 + id}`
const tripCode = (id) => `TR-${String(400 + id).padStart(4, '0')}`

// รหัสชั่วคราวตอน INSERT (ยังไม่รู้ id) ต้องไม่ซ้ำกัน ไม่งั้นรายการที่สร้างพร้อมกันจะชนกันที่ UNIQUE
const tempCode = () => `~${randomBytes(5).toString('hex')}`

module.exports = { requestCode, tripCode, tempCode }
