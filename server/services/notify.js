const { query } = require('../config/db')
const { emit } = require('./realtime')

// บันทึกแจ้งเตือนลงตาราง แล้วส่งแบบ real-time ไปยังห้องที่เกี่ยวข้อง
// target: { role: 'admin' } | { role: 'branch', branchId } | { userId, role: 'driver' }
// เรียกใน transaction: ส่ง real-time หลังบันทึกสำเร็จเท่านั้น (ถ้างานถูกยกเลิก ผู้ใช้จะไม่เห็นแจ้งเตือนลอย ๆ)
const MAX_MESSAGE = 255 // ความยาวคอลัมน์ message
const notify = async (target, type, fullMessage, link = null, conn) => {
    // ข้อความยาวเกินให้ตัดท้าย: แจ้งเตือนต้องไม่ทำให้งานหลัก (รับของ ขาย ปฏิเสธ) ล้มเหลว
    const message = fullMessage.length > MAX_MESSAGE ? `${fullMessage.slice(0, MAX_MESSAGE - 1)}…` : fullMessage
    const row = {
        user_id: target.userId || null,
        role: target.role || null,
        branch_id: target.branchId || null,
        type,
        message,
        link,
    }
    const res = await query('INSERT INTO notification SET ?', [row], conn)
    const payload = { id: res.insertId, type, message, link, createdAt: new Date().toISOString() }

    const send = () => {
        if (target.userId && target.role === 'driver') emit(`driver:${target.userId}`, 'notification', payload)
        else if (target.role === 'branch') emit(`branch:${target.branchId}`, 'notification', payload)
        else if (target.role === 'admin') emit('admin', 'notification', payload)
        else if (target.role === 'executive') emit('exec', 'notification', payload)
    }
    if (conn?.afterCommit) conn.afterCommit.push(send)
    else send()
}

module.exports = { notify }
