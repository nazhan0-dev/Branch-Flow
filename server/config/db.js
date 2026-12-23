const mysql = require('mysql2/promise')

// เวลาในฐานข้อมูลเป็น UTC ทั้งหมด หน้าเว็บแปลงเป็นเวลาไทยเอง
const pool = mysql.createPool({
    uri: process.env.DATABASE_URL || 'mysql://root@localhost:3306/branch_logistics',
    timezone: 'Z',
    dateStrings: false,
    connectionLimit: 10,
    decimalNumbers: true,
})

pool.on('connection', (conn) => {
    conn.query("SET time_zone = '+00:00'")
})

// conn ส่งมาเมื่ออยู่ใน transaction ไม่ส่ง = ใช้ pool
const query = async (sql, params = [], conn = pool) => {
    const [rows] = await conn.query(sql, params)
    return rows
}

const one = async (sql, params = [], conn = pool) => {
    const rows = await query(sql, params, conn)
    return rows[0] || null
}

// รันหลายคำสั่งเป็นก้อนเดียว: ถ้ามี error ระหว่างทาง ทุกอย่างถูกยกเลิก
//  - READ COMMITTED: หลังรอล็อกเสร็จจะเห็นข้อมูลที่อีกรายการเพิ่งบันทึก (ค่าปกติของ MySQL เห็นภาพเก่าตอนเริ่ม transaction)
//  - ชนกันจน MySQL ยกเลิกให้ (deadlock) → ลองใหม่เอง ฟังก์ชัน fn จึงอาจถูกเรียกมากกว่า 1 ครั้ง
//  - งานที่ย้อนกลับไม่ได้ (เช่น ส่ง socket) ให้ใส่ใน conn.afterCommit จะทำหลังบันทึกสำเร็จเท่านั้น
const MAX_TRIES = 6
const transaction = async (fn) => {
    for (let attempt = 1; ; attempt++) {
        const conn = await pool.getConnection()
        conn.afterCommit = []
        try {
            await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED')
            await conn.beginTransaction()
            const result = await fn(conn)
            await conn.commit()
            for (const task of conn.afterCommit) task()
            return result
        } catch (err) {
            await conn.rollback()
            if (err.code !== 'ER_LOCK_DEADLOCK' || attempt >= MAX_TRIES) throw err
        } finally {
            conn.release()
        }
        await new Promise((done) => setTimeout(done, attempt * 10 + Math.random() * 30))
    }
}

module.exports = { pool, query, one, transaction }
